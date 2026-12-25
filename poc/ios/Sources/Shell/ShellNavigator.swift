import UIKit

/// Owns the native stack. Pushes only after the next screen reports ready (or the timeout fires),
/// and keeps WebViews alive only for the top screen and the one below it (the live window).
@MainActor
final class ShellNavigator: NSObject, UINavigationControllerDelegate, ScreenCallHandler {
    let navigationController = UINavigationController()
    let pool: SparePool
    /// Push without waiting longer than this for `ready` (docs/architecture.md: 150ms).
    var readyTimeout: Duration = .milliseconds(150)
    /// Number of screens from the top that keep a live WebView.
    var liveWindow = 2

    private var pushing = false

    init(window: UIWindow) {
        pool = SparePool(window: window)
        super.init()
        navigationController.delegate = self
        navigationController.navigationBar.prefersLargeTitles = false
    }

    func start(rootURL: String) {
        pool.replenish()
        Task {
            let started = Metrics.now()
            let (pooled, hit) = await pool.take()
            let screen = makeScreen(url: rootURL)
            screen.navigationItem.rightBarButtonItem = labMenu()
            pooled.callHandler = self
            _ = try? await pooled.render(url: rootURL)
            screen.attach(pooled, rendered: true)
            navigationController.setViewControllers([screen], animated: false)
            Metrics.shared.mark("launch.firstReady", ["hit": hit, "ms": Metrics.now() - started])
            if BenchRunner.requested {
                await BenchRunner(navigator: self, firstReadyAt: Metrics.now()).run()
            } else if ScenarioRunner.requested != nil {
                await ScenarioRunner(navigator: self).run()
            }
        }
    }

    // MARK: Push

    func push(url: String, tappedAt: Double?) async {
        guard !pushing else { return } // Ignore taps that arrive while a push is being prepared.
        pushing = true
        defer { pushing = false }

        let received = Metrics.now()
        let (pooled, hit) = await pool.take()
        let screen = makeScreen(url: url)
        pooled.callHandler = self
        pool.park(pooled)

        if let top = navigationController.topViewController as? ScreenViewController {
            Task { await top.captureBeforeCovered() }
        }

        // Race `ready` against the timeout; whichever comes first starts the push.
        var readyResult: [String: Any]?
        let render = Task { try await pooled.render(url: url) }
        let deadline = ContinuousClock.now.advanced(by: readyTimeout)
        let via: String = await withTaskGroup(of: String.self) { group in
            group.addTask { _ = try? await render.value; return "ready" }
            group.addTask { try? await Task.sleep(until: deadline, clock: .continuous); return "timeout" }
            let first = await group.next()!
            group.cancelAll()
            return first
        }
        if via == "ready" { readyResult = try? await render.value }

        screen.attach(pooled, rendered: via == "ready")
        let pushAt = Metrics.now()
        navigationController.pushViewController(screen, animated: true)

        Metrics.shared.mark("push", [
            "url": url, "wv": pooled.id, "spareHit": hit, "via": via,
            "tapToNative": tappedAt.map { received - $0 } ?? -1,
            "tapToPush": tappedAt.map { pushAt - $0 } ?? -1,
            "nativeToPush": pushAt - received,
            "frameVia": readyResult?["frameVia"] ?? "-",
        ])

        if via == "timeout" {
            _ = try? await render.value
            screen.markReady()
            Metrics.shared.mark("push.lateReady", ["url": url, "ms": Metrics.now() - received])
        }
    }

    // MARK: Live window

    func navigationController(_ navigationController: UINavigationController, didShow viewController: UIViewController, animated: Bool) {
        let screens = navigationController.viewControllers.compactMap { $0 as? ScreenViewController }
        let boundary = max(0, screens.count - liveWindow)
        for (index, screen) in screens.enumerated() {
            if index < boundary {
                Task { await screen.hibernate() }
            } else if !screen.isLive {
                Task { await screen.restore() }
            }
        }
        Metrics.shared.mark("stack", ["depth": screens.count, "live": screens.filter(\.isLive).count, "spares": pool.warmCount])
    }

    // MARK: ScreenCallHandler

    func handleCall(module: String, method: String, params: [String: Any], from: PooledWebView) async throws -> Any? {
        switch (module, method) {
        case ("navigation", "push"):
            guard let url = params["url"] as? String else { throw BridgeError.malformed }
            await push(url: url, tappedAt: params["tappedAt"] as? Double)
            return nil
        case ("bench", "echo"):
            return params
        default:
            throw BridgeError.remote(code: "not_found", message: "\(module).\(method)")
        }
    }

    // MARK: Helpers

    private func makeScreen(url: String) -> ScreenViewController {
        ScreenViewController(url: url, navigator: self)
    }

    private func labMenu() -> UIBarButtonItem {
        let menu = UIMenu(children: [
            UIAction(title: "Memory Lab") { [weak self] _ in
                guard let self else { return }
                self.navigationController.present(UINavigationController(rootViewController: MemoryLabViewController()), animated: true)
            },
            UIAction(title: "Export CSV") { [weak self] _ in
                guard let self, let url = Metrics.shared.exportCSV() else { return }
                self.navigationController.present(UIActivityViewController(activityItems: [url], applicationActivities: nil), animated: true)
            },
            UIAction(title: "Spare pool: 1") { [weak self] _ in self?.pool.capacity = 1 },
            UIAction(title: "Spare pool: 2") { [weak self] _ in self?.pool.capacity = 2 },
        ])
        return UIBarButtonItem(image: UIImage(systemName: "gauge"), menu: menu)
    }
}
