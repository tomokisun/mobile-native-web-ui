import ObjectiveC
import UIKit

/// One entry on a native stack, drawn by the web or natively.
@MainActor
public final class ScreenHandle {
    public let id: String
    public let url: String
    public let presentation: Presentation
    /// The pattern of the route, which says nothing about the user.
    let route: String
    public internal(set) weak var viewController: UIViewController?

    /// The screen that receives the result when this one closes.
    let openerID: String?
    var result: Any?
    var guarded = false
    /// True while one of the page's calls waits for the screen to be on its stack. The later ones wait for that call.
    var isPlacing = false
    var placing: [CheckedContinuation<Void, Never>] = []
    /// Events for a hibernated screen wait here until it is drawn again.
    var pendingEvents: [NativeEvent] = []
    /// The page began to load before the last login or logout, so its data may be another user's.
    var missedSessionChange = false

    init(id: String = UUID().uuidString, url: String, route: String, presentation: Presentation, openerID: String?) {
        self.id = id
        self.url = url
        self.route = route
        self.presentation = presentation
        self.openerID = openerID
    }
}

private var handleKey: UInt8 = 0

extension UIViewController {
    var screenHandle: ScreenHandle? {
        get { objc_getAssociatedObject(self, &handleKey) as? ScreenHandle }
        set {
            objc_setAssociatedObject(self, &handleKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            newValue?.viewController = self
        }
    }
}
