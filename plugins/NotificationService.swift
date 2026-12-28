import UserNotifications
import UIKit
import ImageIO

final class NotificationService: UNNotificationServiceExtension {
  private let lock = NSLock()
  private var finish: ((UNNotificationContent) -> Void)?
  private var original: UNNotificationContent?
  private var task: URLSessionDownloadTask?

  private func deliver(_ content: UNNotificationContent?) {
    lock.lock()
    let callback = finish
    finish = nil
    let value = content ?? original
    lock.unlock()
    if let value = value { callback?(value) }
  }

  override func didReceive(_ request: UNNotificationRequest, withContentHandler handler: @escaping (UNNotificationContent) -> Void) {
    original = request.content
    finish = handler
    let info = request.content.userInfo
    let body = info["body"] as? [String:Any] ?? info["data"] as? [String:Any]
    let rich = info["richContent"] as? [String:Any]
    let hosts: Set<String> = ["api.supermacs.ie","asmaakelhamd.com","bazookaegy.com","buffalonlineorderingprod.s3-accelerate.amazonaws.com","buffalonlineorderingprod.s3.eu-west-1.amazonaws.com","cdn.shopify.com","el-marakby.b-cdn.net","foodics-console-production.s3.eu-west-1.amazonaws.com","images.deliveryhero.io","images.getrecipekit.com","img.ananinja.com","kosharyzaman.menufaster.com","s3-eu-west-1.amazonaws.com","salsaaa.com","scenenow.com","snapcalorie-webflow-website.s3.us-east-2.amazonaws.com","static.zyda.com","talabat.dhmedia.io","thordzscvetvuqofbbei.supabase.co"]
    guard let raw = (body?["browseImage"] ?? rich?["image"]) as? String,
          let url = URL(string: raw), url.scheme == "https", hosts.contains(url.host ?? ""),
          let copy = request.content.mutableCopy() as? UNMutableNotificationContent else { deliver(nil); return }
    let session = URLSession(configuration: .ephemeral)
    task = session.downloadTask(with: URLRequest(url: url, timeoutInterval: 9)) { [weak self] file, response, _ in
      defer { self?.deliver(copy) }
      guard let file = file, let http = response as? HTTPURLResponse, http.statusCode == 200,
            http.url?.scheme == "https", hosts.contains(http.url?.host ?? ""),
            let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 5000000,
            let src = CGImageSourceCreateWithURL(file as CFURL, nil),
            let thumb = CGImageSourceCreateThumbnailAtIndex(src, 0, [
              kCGImageSourceCreateThumbnailFromImageAlways:true,
              kCGImageSourceCreateThumbnailWithTransform:true,
              kCGImageSourceThumbnailMaxPixelSize:900] as CFDictionary),
            let jpg = UIImage(cgImage: thumb).jpegData(compressionQuality:0.85) else { return }
      let local = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".jpg")
      do {
        try jpg.write(to:local)
        copy.attachments = [try UNNotificationAttachment(identifier:"meal",url:local)]
      } catch { try? FileManager.default.removeItem(at:local) }
    }
    task?.resume()
    session.finishTasksAndInvalidate()
  }

  override func serviceExtensionTimeWillExpire() {
    task?.cancel()
    deliver(nil)
  }
}
