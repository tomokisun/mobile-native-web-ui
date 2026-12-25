import UIKit

/// Sums how late display-link callbacks arrive while the app's main thread is animating.
@MainActor
final class FrameMonitor: NSObject {
    private var link: CADisplayLink?
    private var last: CFTimeInterval?
    private var lateMs = 0.0

    override init() {
        super.init()
        link = CADisplayLink(target: self, selector: #selector(tick))
        link?.add(to: .main, forMode: .common)
    }

    @objc private func tick(_ link: CADisplayLink) {
        if let last {
            let extra = link.timestamp - last - link.duration
            if extra > link.duration / 2 { lateMs += extra * 1000 }
        }
        last = link.timestamp
    }

    func stop() -> Double {
        link?.invalidate()
        return lateMs
    }
}
