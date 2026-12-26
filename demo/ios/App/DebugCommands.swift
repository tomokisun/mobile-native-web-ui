#if DEBUG
import MNWUI
import UIKit
import WebKit

/// What the UI tests can ask of the running app.
@MainActor
struct DebugCommands {
    let shell: Shell
    let window: UIWindow

    func run(_ command: String) async -> String? {
        switch command {
        case "state": return state()
        case "kill-visible": shell.debug.killVisibleWebView()
        case "kill-hidden": killHidden()
        case "check-updates": return (try? await shell.checkForUpdates().rawValue) ?? "error"
        case "exit-in-background": exitInBackground()
        case "memory-warning": shell.debug.simulateMemoryWarning()
        case "watch-touches": _ = await evaluate(Self.watchTouches)
        case "touches": return await evaluate("window.demoTouches.join(' ')")
        default: return nil
        }
        return "ok"
    }

    /// Notes which touch events the visible page gets, to tell a lost touch from a lost call.
    private static let watchTouches = """
        window.demoTouches = [];
        for (const type of ['touchstart', 'touchend', 'touchcancel', 'click', 'dblclick', 'scroll'])
          document.addEventListener(type, (event) => {
            demoTouches.push(Math.round(event.timeStamp) + ':' + type + (event.defaultPrevented ? '!' : '') + '@' + (event.target.closest?.('button')?.textContent ?? event.target.nodeName));
          }, { capture: true, passive: true });
        'watching'
        """

    private func evaluate(_ script: String) async -> String? {
        guard let view = visibleStack?.topViewController?.view, let webView = webViews(in: view).first else { return nil }
        return try? await webView.evaluateJavaScript(script) as? String
    }

    private func state() -> String {
        let status = shell.status
        let object: [String: Any] = [
            "url": status.visibleURL ?? "", "depth": visibleStack?.viewControllers.count ?? 0,
            "live": status.liveWebViews, "spares": status.warmSpareWebViews, "hibernated": status.hibernatedScreens,
            "bundle": status.bundleVersion,
            "dark": shell.rootViewController.traitCollection.userInterfaceStyle == .dark,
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

    /// Ends the process a moment after the app leaves the screen, as iOS does to free memory.
    private func exitInBackground() {
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in
            _ = UIApplication.shared.beginBackgroundTask()
            // The system ends apps with SIGKILL, long after it has saved their scenes.
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { kill(getpid(), SIGKILL) }
        }
    }

    private func webViews(in view: UIView) -> [WKWebView] {
        (view as? WKWebView).map { [$0] } ?? view.subviews.flatMap(webViews)
    }
}
#endif
