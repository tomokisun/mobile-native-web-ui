import UIKit

/// Keeps WebViews with the runtime evaluated. They wait behind the root view: inside the
/// window, so WebKit keeps drawing them, but never visible.
@MainActor
final class SparePool {
    var capacity: Int { didSet { replenish() } }
    private let environment: WebEnvironment
    private let parking = UIView()
    private var spares: [ScreenWebView] = []
    private var failures = 0

    init(environment: WebEnvironment, capacity: Int) {
        self.environment = environment
        self.capacity = capacity
        parking.isUserInteractionEnabled = false
        parking.accessibilityElementsHidden = true
        parking.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    var count: Int { spares.count }
    var warmCount: Int { spares.count { $0.state == .warm } }

    func start(in window: UIWindow) {
        parking.frame = window.bounds
        window.insertSubview(parking, at: 0)
        replenish()
    }

    /// A warm spare when there is one (a hit); otherwise waits for the next (a miss).
    func take() async throws -> (webView: ScreenWebView, hit: Bool) {
        if let index = spares.firstIndex(where: { $0.state == .warm }) {
            let spare = spares.remove(at: index)
            spare.claim()
            failures = 0
            replenish()
            return (spare, true)
        }
        let spare = spares.isEmpty ? make() : spares.removeFirst()
        replenish()
        await spare.waitUntilWarm()
        guard spare.state == .warm else {
            spare.dispose()
            throw BridgeError(code: "webview_unavailable", message: "the web runtime did not start")
        }
        spare.claim()
        return (spare, false)
    }

    /// Takes back a WebView whose screen closed or hibernated. The only place screens let go of one.
    func release(_ webView: ScreenWebView) {
        webView.dispose()
    }

    /// Hosts a WebView while it draws a screen that is not on the stack yet.
    func park(_ webView: ScreenWebView) {
        webView.webView.frame = parking.bounds
        hide(webView)
    }

    private func hide(_ webView: ScreenWebView) {
        // The status bar tap only works while a single scroll view in the window asks for it.
        webView.webView.scrollView.scrollsToTop = false
        parking.addSubview(webView.webView)
    }

    /// Frees the spares under memory pressure. The next `take` or `replenish` brings them back.
    func drain() {
        spares.forEach { $0.dispose() }
        spares = []
    }

    func replenish() {
        guard parking.window != nil else { return }
        while spares.count < capacity { spares.append(make()) }
        while spares.count > capacity { spares.removeLast().dispose() }
    }

    private func make() -> ScreenWebView {
        let spare = ScreenWebView(environment: environment, frame: parking.bounds)
        hide(spare)
        spare.onTerminate = { [weak self] dead in self?.replace(dead) }
        return spare
    }

    /// Backs off so a bundle that cannot start does not spin.
    private func replace(_ dead: ScreenWebView) {
        guard spares.contains(where: { $0 === dead }) else { return }
        spares.removeAll { $0 === dead }
        dead.dispose()
        failures += 1
        let delay = min(pow(2, Double(failures)) * 0.1, 10)
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            self?.replenish()
        }
    }
}
