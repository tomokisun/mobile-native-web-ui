import UIKit

/// Keeps `capacity` WebViews with the runtime evaluated, parked in the window so rAF keeps running.
@MainActor
final class SparePool {
    var capacity: Int { didSet { replenish() } }
    /// Hosts spares and WebViews that are rendering before they are attached to a screen.
    let parking: UIView
    private var spares: [PooledWebView] = []

    init(window: UIWindow, capacity: Int = 1) {
        self.capacity = capacity
        parking = UIView(frame: window.bounds)
        parking.isUserInteractionEnabled = false
        parking.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        // Behind the root view: in the window (so WebKit treats it as visible) but never seen.
        window.insertSubview(parking, at: 0)
    }

    var warmCount: Int { spares.filter { $0.state == .warm }.count }

    /// Returns a warm spare if one is ready (a hit); otherwise creates one and waits (a miss).
    func take() async -> (webView: PooledWebView, hit: Bool) {
        if let index = spares.firstIndex(where: { $0.state == .warm }) {
            let spare = spares.remove(at: index)
            replenish()
            return (spare, true)
        }
        let spare = spares.first(where: { $0.state == .loading }) ?? make()
        spares.removeAll { $0 === spare }
        replenish()
        await spare.waitUntilWarm()
        return (spare, false)
    }

    func replenish() {
        spares.removeAll { $0.state == .terminated }
        while spares.count < capacity { spares.append(make()) }
        while spares.count > capacity { spares.removeLast().dispose() }
    }

    /// Moves a WebView into the parking view so it can render off-screen.
    func park(_ pooled: PooledWebView) {
        pooled.webView.frame = parking.bounds
        parking.addSubview(pooled.webView)
    }

    private func make() -> PooledWebView {
        let pooled = PooledWebView(frame: parking.bounds)
        parking.addSubview(pooled.webView)
        pooled.onTerminate = { [weak self] dead in
            self?.spares.removeAll { $0 === dead }
            dead.dispose()
            self?.replenish()
        }
        return pooled
    }
}
