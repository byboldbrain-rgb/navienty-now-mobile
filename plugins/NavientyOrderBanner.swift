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
  let category: String
  init(props: String) {
    let parsed = try? JSONDecoder().decode(StateData.self, from: Data(props.utf8))
    data = parsed
    if let id = parsed?.id, UUID(uuidString:id) != nil,
       let group = WidgetsStorage.appGroupIdentifier,
       let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:group),
       let kind = try? String(contentsOf:root.appendingPathComponent("ExpoWidgets/order-\(id).kind"), encoding:.utf8) {
      category = kind
    } else { category = "" }
  }

  private let green = Color(red:0, green:0.57, blue:0.26)
  private var riding: Bool { data?.phase == "out_for_delivery" }
  private var progress: CGFloat {
    switch data?.phase {
    case "confirmed": return 0.15
    case "preparing": return 0.40
    case "out_for_delivery":
      guard let start = data?.departure else { return 0.55 }
      let elapsed = (data?.sample ?? Date().timeIntervalSince1970) - start
      return 0.55 + 0.40 * CGFloat(min(1, max(0, elapsed / 2400)))
    case "delivered": return 1
    case "cancelled": return 0
    default: return 0.05
    }
  }

  private var scene: (title:String, slot:Int, icon:String) {
    switch data?.phase {
    case "confirmed": return ("طلبك اتأكد",1,"checkmark.circle.fill")
    case "preparing":
      switch category {
      case "supermarket": return ("بنجمّع طلبك",4,"cart.fill")
      case "bookstore": return ("بنجهّز طلبك",5,"book.fill")
      case "personal-care": return ("بنجهّز منتجاتك",6,"bag.fill")
      case "request-anything": return ("بنشتري طلبك",7,"shippingbox.fill")
      case "restaurants": return ("بنجهّز أكلك",3,"fork.knife")
      default: return ("بنجهّز طلبك",3,"bag.fill")
      }
    case "out_for_delivery": return ("طلبك في الطريق",9,"bicycle")
    case "delivered": return ("طلبك وصل بالسلامة",8,"checkmark.seal.fill")
    case "cancelled": return ("طلبك اتلغى",2,"xmark.circle.fill")
    default: return ("استلمنا طلبك",0,"clock.fill")
    }
  }

  private func thumbnail(_ name: String, slot: Int? = nil) -> UIImage? {
    guard let group = WidgetsStorage.appGroupIdentifier,
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
          let source = CGImageSourceCreateWithURL(container.appendingPathComponent("ExpoWidgets/\(name)").absoluteURL as CFURL, nil)
    else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: (slot == nil ? 180 : 600)
    ]
    guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    if let slot = slot {
      let w = CGFloat(thumbnail.width)/3
      let h = CGFloat(thumbnail.height)/3
      let rect = CGRect(x:CGFloat(slot%3)*w,y:CGFloat(slot/3)*h,width:w,height:h)
      guard let crop = thumbnail.cropping(to:rect) else { return nil }
      return UIImage(cgImage:crop)
    }
    return UIImage(cgImage: thumbnail)
  }

  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  private var entrance: AnyTransition {
    if reduceMotion { return .opacity }
    let angle: Double = scene.slot == 0 ? -75 : (scene.slot == 2 ? 30 : -12)
    return .asymmetric(insertion: .modifier(
      active: ScenePose(angle:angle, lift:scene.slot == 3 ? 14 : -9, size:0.68),
      identity: ScenePose(angle:0,lift:0,size:1)
    ).combined(with:.opacity), removal:.opacity)
  }

  private struct ScenePose: ViewModifier {
    let angle: Double
    let lift: CGFloat
    let size: CGFloat
    func body(content:Content) -> some View {
      content.rotationEffect(.degrees(angle)).scaleEffect(size).offset(y:lift)
    }
  }

  // Animate a second layer independently of the illustration on preparation updates.
  @ViewBuilder private var detail: some View {
    if data?.phase == "preparing" && !reduceMotion {
      let cooking = scene.slot == 3
      let symbol = cooking ? "wind" : (scene.slot == 5 ? "pencil" : (scene.slot == 6 ? "sparkles" : (scene.slot == 7 ? "shippingbox.fill" : "leaf.fill")))
      SwiftUI.Image(systemName:symbol)
        .font(.system(size:11,weight:.medium))
        .foregroundColor(green)
        .rotationEffect(.degrees(cooking ? -90 : 15))
        .offset(x:25,y:-23)
        .id(data?.sample)
        .transition(.asymmetric(
          insertion:.offset(x:-7,y:cooking ? 21 : -10).combined(with:.opacity),
          removal:.opacity
        ))
        .animation(.easeOut(duration:1.3),value:data?.sample)
        .accessibilityHidden(true)
    }
  }

  private var route: some View {
    GeometryReader { box in
      let span = box.size.width
      ZStack(alignment:.bottomTrailing) {
        Capsule().fill(Color.black.opacity(0.13)).frame(height:5)
        Capsule().fill(green).frame(width:span*progress,height:5)
        if riding {
          Group {
            if let bike = thumbnail("home-bike.img") {
              SwiftUI.Image(uiImage:bike).resizable().scaledToFit()
            } else {
              SwiftUI.Image(systemName:"bicycle").foregroundColor(green)
            }
          }.frame(width:48,height:36,alignment:.bottom)
            .offset(x: -min(max(0, span-48), max(0, span*progress-24)),y:-4)
            .transition(reduceMotion ? .opacity : .offset(x:40,y:0).combined(with:.opacity))
        }
      }.frame(width:span,height:box.size.height,alignment:.bottomTrailing)
        .animation(reduceMotion ? nil : .easeInOut(duration:1.6), value:progress)
    }.frame(height:riding ? 41 : 5)
  }

  var body: some View {
    VStack(spacing: riding ? 0 : 9) {
      HStack(spacing:10) {
        if !riding {
          Group {
            if let image = thumbnail("order-scenes-v1.png",slot:scene.slot) {
              SwiftUI.Image(uiImage:image).resizable().scaledToFit()
            } else {
              SwiftUI.Image(systemName:scene.icon).font(.largeTitle)
                .foregroundColor(scene.slot == 2 ? .red : green)
            }
          }.frame(width:72,height:64).overlay(detail).id(scene.slot).transition(entrance)
        }
        Spacer(minLength:0)
        VStack(alignment: .trailing, spacing: 3) {
          Text(data?.store?.isEmpty == false ? (data?.store ?? "") : "Navienty Now")
            .font(.system(size: 14, weight: .medium)).foregroundColor(Color(white: 0.36)).lineLimit(1)
          Text(scene.title).font(.system(size: 20, weight: .bold)).foregroundColor(.black)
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
      route
    }
    .animation(reduceMotion ? nil : .spring(response:0.65,dampingFraction:0.65),value:scene.slot)
    .environment(\.layoutDirection, .leftToRight)
    .padding(.horizontal, 18).padding(.vertical, 12)
    .frame(maxWidth: .infinity)
    .background(Color.white.opacity(0.95))
  }
}
