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
    /// Memory is short: nothing comes back to the pool until the next `take` or `replenish`.
    private var isDrained = false
    private var trimming: Task<Void, Never>?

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
        var spare = spares.isEmpty ? make() : spares.removeFirst()
        await spare.waitUntilWarm()
        // iOS ends several processes at once, so a screen that lost its own may get one that ends as well.
        if spare.state != .warm, spare.failure == nil {
            spare.dispose()
            spare = make()
            await spare.waitUntilWarm()
        }
        // Not earlier: launching two processes at once slows down the one a screen waits for.
        replenish()
        guard spare.state == .warm else {
            spare.dispose()
            throw BridgeError(code: "webview_unavailable", message: spare.failure ?? "the web runtime did not start")
        }
        spare.claim()
        return (spare, false)
    }

    /// Takes back a WebView whose screen closed or hibernated. The only place screens let go of one.
    /// It becomes a spare, long before a replacement would finish launching. The pool may hold one
    /// more than `capacity` for a while, so going back and forth does not launch processes at all.
    func release(_ webView: ScreenWebView, _ lastCalls: ScreenWebView.LastCalls? = nil) {
        if let lastCalls { webView.leave(lastCalls) }
        guard webView.state == .claimed, webView.hasDrawn, webView.languageVersion == environment.languageVersion,
              !isDrained, parking.window != nil, spares.count <= capacity else {
            return webView.retire()
        }
        // The user may open the next screen right after closing this one, and loading at the same time
        // slows that down. With no other spare warm, the next screen may need this one soon.
        webView.reuse(after: warmCount > 0 ? .milliseconds(60) : .zero)
        park(webView)
        watch(webView)
        // First, so that a `take` with nothing warm waits for this one.
        spares.insert(webView, at: 0)
        trimWhenQuiet()
    }

    /// Hosts a WebView while it draws a screen that is not on the stack yet.
    func park(_ webView: ScreenWebView) {
        hide(webView)
        webView.webView.frame = parking.bounds
    }

    private func hide(_ webView: ScreenWebView) {
        // The status bar tap only works while a single scroll view in the window asks for it.
        webView.webView.scrollView.scrollsToTop = false
        parking.addSubview(webView.webView)
        webView.webView.translatesAutoresizingMaskIntoConstraints = true
        webView.webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    /// Frees the spares under memory pressure. The next `take` or `replenish` brings them back.
    func drain() {
        isDrained = true
        spares.forEach { $0.retire() }
        spares = []
    }

    /// Swaps the spares for ones in the new language.
    func languageChanged() {
        drain()
        replenish()
    }

    func replenish() {
        isDrained = false
        guard parking.window != nil else { return }
        while spares.count < capacity { spares.append(make()) }
        trimWhenQuiet()
    }

    /// Drops spares over capacity once nobody has opened or closed a screen for a few seconds.
    private func trimWhenQuiet() {
        trimming?.cancel()
        trimming = nil
        guard spares.count > capacity else { return }
        trimming = Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled, let self else { return }
            while spares.count > capacity {
                spares.remove(at: spares.firstIndex { $0.state != .warm } ?? 0).dispose()
            }
        }
    }

    private func watch(_ spare: ScreenWebView) {
        spare.onTerminate = { [weak self] dead in self?.replace(dead) }
    }

    private func make() -> ScreenWebView {
        let spare = ScreenWebView(environment: environment, frame: parking.bounds)
        hide(spare)
        watch(spare)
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
