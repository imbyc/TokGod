import AppKit
import QuartzCore

func sprite(_ pet: Int, _ frame: Int) -> NSImage {
  NSImage(contentsOf: resources.appendingPathComponent("pets/\(petNames[pet])-\(frame).png"))!
}

// Build the same two bounce poses as the Windows client. Only the flat belly
// band changes height; the feet stay planted and the head moves as a unit.
func shifted(_ image: CGImage, by offset: Int) -> CGImage {
  let width = image.width
  let height = image.height
  let stride = width * 4
  let context = CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: stride,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
  let pixels = context.data!
  memmove(
    pixels.advanced(by: max(0, offset) * stride), pixels.advanced(by: max(0, -offset) * stride),
    (18 - max(0, offset)) * stride)
  if offset > 0 { memset(pixels, 0, offset * stride) }
  return context.makeImage()!
}

final class TrayMotion {
  private let layer = CALayer()
  private var pet = -1, level = -1
  private var frames = [CGImage]()
  init(_ button: NSStatusBarButton) {
    let blank = NSImage(size: NSSize(width: 21, height: 18))
    button.image = blank
    button.imagePosition = .imageLeft
    button.wantsLayer = true
    layer.frame = CGRect(x: 6, y: (button.bounds.height - 18) / 2, width: 21, height: 18)
    layer.magnificationFilter = .nearest
    layer.minificationFilter = .nearest
    layer.contentsScale = 2
    layer.autoresizingMask = [.layerMinYMargin, .layerMaxYMargin]
    button.layer?.addSublayer(layer)
  }
  func set(_ selected: Int, _ rate: Int) {
    let next = rate == 0 ? 0 : rate >= 10_000_000 ? 110 : rate >= 1_000_000 ? 180 : 300
    guard pet != selected || level != next else { return }
    if pet != selected {
      pet = selected
      frames = (0...7).map {
        sprite(selected, $0).cgImage(forProposedRect: nil, context: nil, hints: nil)!
      }
      frames += [shifted(frames[6], by: 2), shifted(frames[6], by: -1)]
    }
    level = next
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }
    layer.removeAnimation(forKey: "bite")
    layer.contents = frames[level == 0 ? 7 : 0]
    guard level > 0 else { return }
    let bite = [0, 1, 2, 3, 4, 5]
    let sequence =
      level == 110
      ? Array(repeating: bite, count: 9).flatMap { $0 } + [0, 1, 2, 3, 8, 6, 9, 6, 4, 5] : bite
    var elapsed = 0
    var starts = [Int]()
    for frame in sequence {
      starts.append(elapsed)
      elapsed += [8: 80, 6: 100, 9: 120][frame] ?? level
    }
    let motion = CAKeyframeAnimation(keyPath: "contents")
    motion.values = sequence.map { frames[$0] }
    motion.keyTimes = (starts + [elapsed]).map { NSNumber(value: Double($0) / Double(elapsed)) }
    motion.calculationMode = .discrete
    motion.duration = Double(elapsed) / 1000
    motion.repeatCount = .infinity
    layer.add(motion, forKey: "bite")
  }
}
