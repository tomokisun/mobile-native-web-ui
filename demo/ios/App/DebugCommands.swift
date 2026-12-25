#if DEBUG
import MNWUI
import UIKit
import WebKit

/// What the UI tests can ask of the running app.
@MainActor
struct DebugCommands {
    let shell: Shell
    let window: UIWindow

    func run(_ command: String) -> String? {
        switch command {
        case "state": return state()
        case "kill-visible": shell.debug.killVisibleWebView()
        case "kill-hidden": killHidden()
        case "memory-warning": shell.debug.simulateMemoryWarning()
        default: return nil
        }
        return "ok"
    }

    private func state() -> String {
        let status = shell.status
        let object: [String: Any] = [
            "url": status.visibleURL ?? "", "depth": visibleStack?.viewControllers.count ?? 0,
            "live": status.liveWebViews, "spares": status.warmSpareWebViews, "hibernated": status.hibernatedScreens,
        ]
        return String(decoding: (try? JSONSerialization.data(withJSONObject: object)) ?? Data(), as: UTF8.self)
    }

    private var visibleStack: UINavigationController? {
        var top = shell.rootViewController
        while let next = top.presentedViewController { top = next }
        return top as? UINavigationController ?? (top as? UITabBarController)?.selectedViewController as? UINavigationController
    }

    /// Kills the web process of every WebView the user cannot see: covered screens, other tabs and spares.
    private func killHidden() {
        let stacks = (shell.rootViewController as? UITabBarController)?.viewControllers?.compactMap { $0 as? UINavigationController } ?? []
        let visible = visibleStack?.topViewController.map { webViews(in: $0.view) } ?? []
        let screens = stacks.flatMap(\.viewControllers).filter(\.isViewLoaded).flatMap { webViews(in: $0.view) }
        for webView in Set(screens + webViews(in: window)).subtracting(visible) {
            webView.perform(NSSelectorFromString("_killWebContentProcess"))
        }
    }

    private func webViews(in view: UIView) -> [WKWebView] {
        (view as? WKWebView).map { [$0] } ?? view.subviews.flatMap(webViews)
    }
}
#endif
