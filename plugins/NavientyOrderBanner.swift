import SwiftUI
import ImageIO
import UIKit

// The order ID is stable across local and remote ActivityKit updates.
struct NavientyOrderBanner: View {
  struct StateData: Decodable {
    let id: String
    let status: String
    let phase: String?
    let departure: Double?
    let sample: Double?
    let store: String?
  }
  let data: StateData?
  init(props: String) {
    data = try? JSONDecoder().decode(StateData.self, from: Data(props.utf8))
  }

  private let green = Color(red: 0, green: 0.57, blue: 0.26)
  private var progress: CGFloat {
    switch data?.phase {
    case "confirmed": return 0.08
    case "preparing": return 0.14
    case "out_for_delivery":
      guard let start = data?.departure else { return 0.16 }
      let elapsed = (data?.sample ?? Date().timeIntervalSince1970) - start
      return 0.16 + 0.76 * CGFloat(min(1, max(0, elapsed / 2400)))
    case "delivered": return 1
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


  private func thumbnail(_ name: String) -> UIImage? {
    guard let group = WidgetsStorage.appGroupIdentifier,
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
          let source = CGImageSourceCreateWithURL(container.appendingPathComponent("ExpoWidgets/\(name)").absoluteURL as CFURL, nil)
    else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 180
    ]
    guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return UIImage(cgImage: thumbnail)
  }

  private var route: some View {
    GeometryReader { box in
      let span = max(0, box.size.width - 12)
      let travelled = span * progress
      let riding = data?.phase == "out_for_delivery"
      ZStack(alignment: .trailing) {
        Capsule().fill(Color.black.opacity(0.12)).frame(width: span, height: 3)
        Capsule().fill(green).frame(width: travelled, height: 3)
        ForEach(0..<2, id: \.self) { index in
          Circle().fill(Color.white)
            .overlay(Circle().stroke(index == 0 || progress == 1 ? green : Color(white: 0.74), lineWidth: 2))
            .frame(width: 6, height: 6)
            .offset(x: index == 0 ? 3 : 3 - span)
        }
        if riding, let bike = thumbnail("home-bike.img") {
          SwiftUI.Image(uiImage: bike).resizable().scaledToFit()
            .frame(width: 50, height: 40, alignment: .bottom)
            .offset(x: 25 - min(max(25, travelled), max(25, span - 25)), y: -19)
        } else if progress > 0 && progress < 1 {
          Circle().fill(green).frame(width: 9, height: 9).offset(x: 4.5 - travelled)
        }
      }
      .frame(width: span, height: 42, alignment: .trailing)
      .position(x: box.size.width / 2, y: 40)
    }.frame(height: 47)
  }

  var body: some View {
    VStack(spacing: 2) {
      HStack(spacing: 11) {
        Spacer(minLength: 0)
        VStack(alignment: .trailing, spacing: 3) {
          Text(data?.store?.isEmpty == false ? (data?.store ?? "") : "Navienty Now")
            .font(.system(size: 14, weight: .medium)).foregroundColor(Color(white: 0.36)).lineLimit(1)
          Text(title).font(.system(size: 20, weight: .bold)).foregroundColor(.black)
            .lineLimit(1).minimumScaleFactor(0.8)
        }
        Group {
          if let id = data?.id, UUID(uuidString: id) != nil, let image = thumbnail("order-\(id).img") {
            SwiftUI.Image(uiImage: image).resizable().scaledToFit()
          } else {
            SwiftUI.Image(systemName: "bag").font(.title2).foregroundColor(green)
          }
        }.frame(width: 46, height: 46).background(green.opacity(0.06))
          .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
      }
      if data?.phase != "cancelled" { route }
    }
    .environment(\.layoutDirection, .leftToRight)
    .padding(.horizontal, 18).padding(.vertical, 14)
    .frame(maxWidth: .infinity)
    .background(Color.white.opacity(0.95))
  }
}
