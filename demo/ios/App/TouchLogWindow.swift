import UIKit

/// Experiment: says which touches UIKit hands to the app, and to which view.
final class TouchLogWindow: UIWindow {
    static var seen: [String] = []

    private var beat = Date()

    /// Says when the main thread was away.
    func watchMainThread() {
        Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                let away = Date().timeIntervalSince(self.beat)
                if away > 1 { NSLog("demo: main thread away for %.1f s", away) }
                self.beat = Date()
            }
        }
    }

    override func sendEvent(_ event: UIEvent) {
        for touch in event.allTouches ?? [] where touch.phase != .moved && touch.phase != .stationary {
            let stack = (rootViewController as? UITabBarController)?.selectedViewController as? UINavigationController
            let chain: [UIView] = touch.view.map { Array(sequence(first: $0, next: { $0.superview })) } ?? []
            let blocked = chain.first { !$0.isUserInteractionEnabled }.map { "\(type(of: $0))" } ?? "none"
            let isOnPage = chain.contains { "\(type(of: $0))".contains("WebView") }
            Self.seen.append("\(["began", "moved", "stationary", "ended", "cancelled"][min(touch.phase.rawValue, 4)])@\(Int(touch.location(in: self).y))/page=\(isOnPage)/blocked=\(blocked)/moving=\(stack?.transitionCoordinator != nil)/depth=\(stack?.viewControllers.count ?? 0)")
            NSLog("demo: touch %@", "\(["began", "moved", "stationary", "ended", "cancelled"][min(touch.phase.rawValue, 4)]) view=\(touch.view.map { "\(type(of: $0))" } ?? "nil") page=\(isOnPage) blocked=\(blocked) moving=\(stack?.transitionCoordinator != nil) depth=\(stack?.viewControllers.count ?? 0) at=\(touch.location(in: self))")
        }
        super.sendEvent(event)
    }
}
