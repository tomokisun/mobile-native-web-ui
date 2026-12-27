#if DEBUG
import UIKit

/// Knows whether iOS itself cancelled the last tap, for the UI tests. A tap that a gesture of the app or of the page
/// takes over does not count: the window still sees that finger lift.
final class TouchWindow: UIWindow {
    private var start: (point: CGPoint, time: TimeInterval)?
    private var cancelledTap: CGPoint?

    override func sendEvent(_ event: UIEvent) {
        super.sendEvent(event)
        guard event.type == .touches, let touch = event.allTouches?.first else { return }
        let point = touch.location(in: self)
        if touch.phase == .began {
            start = (point, touch.timestamp)
            cancelledTap = nil
        } else if touch.phase == .cancelled, let start, start.point == point, touch.timestamp - start.time < 0.4 {
            cancelledTap = point
        }
    }

    /// Answers once for each tap.
    func takeCancelledTap() -> String {
        defer { cancelledTap = nil }
        return cancelledTap.map { "\($0.x) \($0.y)" } ?? ""
    }
}
#endif
