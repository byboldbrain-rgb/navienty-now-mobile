import SwiftUI
import ImageIO
import UIKit

// The order ID is stable across local and remote ActivityKit updates.
struct NavientyOrderBanner: View {
  struct StateData: Decodable {
    let id: String
    let status: String
    let phase: String?
  }
  let data: StateData?
  init(props: String) {
    data = try? JSONDecoder().decode(StateData.self, from: Data(props.utf8))
  }

  private let green = Color(red: 0, green: 0.69, blue: 0.31)
  private let muted = Color(red: 0.82, green: 0.84, blue: 0.83)
  private var stage: Int {
    switch data?.phase {
    case "confirmed", "preparing": return 1
    case "out_for_delivery": return 2
    case "delivered": return 3
    case "cancelled": return -1
    default: return 0
    }
  }
  private var title: String {
    switch data?.phase {
    case "waiting_confirmation": return "يتم تأكيد طلبك"
    case "confirmed": return "تم تأكيد طلبك"
    case "preparing": return "يتم تجهيز طلبك"
    case "out_for_delivery": return "طلبك في الطريق"
    case "delivered": return "تم توصيل طلبك"
    case "cancelled": return "تم إلغاء طلبك"
    default: return data?.status ?? "Navienty Now"
    }
  }

  private var logo: UIImage? {
    guard let id = data?.id, UUID(uuidString: id) != nil,
          let group = WidgetsStorage.appGroupIdentifier,
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
          let source = CGImageSourceCreateWithURL(container.appendingPathComponent("ExpoWidgets/order-\(id).img") as CFURL, nil)
    else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 156
    ]
    guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return UIImage(cgImage: thumbnail)
  }

  private func marker(_ index: Int, _ symbol: String) -> some View {
    let active = stage == index
    return ZStack {
      if active {
        Circle().fill(green.opacity(0.1))
        Circle().fill(green).padding(4)
      }
      SwiftUI.Image(systemName: symbol)
        .font(.system(size: active ? 18 : 21, weight: .medium))
        .foregroundColor(active ? Color.white : (stage > index ? green : muted))
    }.frame(width: 39, height: 39)
  }

  private func line(_ index: Int) -> some View {
    GeometryReader { box in
      ZStack(alignment: .trailing) {
        Capsule().fill(muted.opacity(0.65))
        Capsule().fill(green).frame(width: box.size.width * (stage > index ? 1 : (stage == index ? 0.2 : 0)))
      }
    }.frame(height: 4)
  }

  var body: some View {
    VStack(spacing: 10) {
      HStack(spacing: 3) {
        marker(3, "mappin.and.ellipse")
        line(2)
        marker(2, "bicycle")
        line(1)
        marker(1, "cart")
        line(0)
        marker(0, stage < 0 ? "xmark" : "checkmark")
        Group {
          if let image = logo {
            SwiftUI.Image(uiImage: image).resizable().scaledToFit()
          } else {
            SwiftUI.Image(systemName: "bag").font(.title2).foregroundColor(green)
          }
        }
        .frame(width: 48, height: 48)
        .background(green.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
      }.environment(\.layoutDirection, .leftToRight)
      Text(title).font(.system(size: 19, weight: .bold)).foregroundColor(.black)
        .lineLimit(1).minimumScaleFactor(0.8)
    }
    .padding(.horizontal, 16).padding(.vertical, 16)
    .frame(maxWidth: .infinity)
    .background(Color.white)
    .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(Color.black.opacity(0.09), lineWidth: 1))
  }
}
