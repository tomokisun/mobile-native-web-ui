import UIKit

/// One route on the native stack. Holds a live WebView while inside the live window,
/// otherwise a snapshot and the route state needed to restore it.
@MainActor
final class ScreenViewController: UIViewController {
    let url: String
    private(set) var live: PooledWebView?
    private(set) var savedState: [String: Any]?
    private var restoring = false
    private var pendingSnapshot: UIImage?
    private let snapshotView = UIImageView()
    private let skeleton = UIActivityIndicatorView(style: .medium)

    var isLive: Bool { live != nil }

    private weak var navigator: ShellNavigator?

    init(url: String, navigator: ShellNavigator) {
        self.url = url
        self.navigator = navigator
        super.init(nibName: nil, bundle: nil)
        title = url
        navigationItem.largeTitleDisplayMode = .never
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        snapshotView.frame = view.bounds
        snapshotView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        snapshotView.contentMode = .top
        view.addSubview(snapshotView)
        skeleton.center = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
        skeleton.autoresizingMask = [.flexibleTopMargin, .flexibleBottomMargin, .flexibleLeftMargin, .flexibleRightMargin]
        skeleton.hidesWhenStopped = true
        view.addSubview(skeleton)
        if let live { install(live.webView) }
    }

    /// Puts a WebView on this screen. `rendered: false` means push happened on timeout,
    /// so a skeleton covers the WebView until `markReady()`.
    func attach(_ pooled: PooledWebView, rendered: Bool) {
        live = pooled
        pooled.callHandler = navigator
        pooled.onTerminate = { [weak self] _ in Task { await self?.recover() } }
        if isViewLoaded { install(pooled.webView) }
        if rendered { markReady() } else { loadViewIfNeeded(); skeleton.startAnimating(); pooled.webView.alpha = 0 }
    }

    func markReady() {
        skeleton.stopAnimating()
        live?.webView.alpha = 1
        snapshotView.image = nil
    }

    /// Called while this screen is still on screen, just before another is pushed over it.
    /// Off-window WebViews can snapshot blank, so the image is taken here, not in `hibernate()`.
    func captureBeforeCovered() async {
        guard let pooled = live else { return }
        let snapshot = await pooled.snapshot()
        // Once recycled, the WebView may already belong to another screen.
        guard live === pooled else { return }
        pendingSnapshot = snapshot
        guard let captured = await pooled.captureState(), live === pooled else { return }
        savedState = captured
    }

    /// Leaves the live window: keep the snapshot and route state, release the WebView.
    func hibernate() async {
        guard let pooled = live, !restoring else { return }
        savedState = await pooled.captureState() ?? savedState
        snapshotView.image = pendingSnapshot
        pendingSnapshot = nil
        live = nil
        navigator?.pool.recycle(pooled)
        Metrics.shared.mark("screen.hibernate", ["url": url, "wv": pooled.id])
    }

    /// Re-enters the live window: render saved state into a spare, then swap it in.
    func restore() async {
        guard let navigator, live == nil, !restoring else { return }
        let pool = navigator.pool
        restoring = true
        defer { restoring = false }
        let started = Metrics.now()
        let (pooled, hit) = await pool.take()
        pooled.callHandler = navigator
        pool.park(pooled)
        do {
            _ = try await pooled.render(url: url, state: savedState)
            attach(pooled, rendered: true)
            Metrics.shared.mark("screen.restore", ["url": url, "wv": pooled.id, "hit": hit, "ms": Metrics.now() - started])
        } catch {
            pooled.dispose()
            Metrics.shared.mark("screen.restore.failed", ["url": url, "error": String(describing: error)])
        }
    }

    /// The WebContent process died while this screen was live: rebuild from the last saved state.
    func recover() async {
        if let dead = live { live = nil; dead.dispose() }
        Metrics.shared.mark("screen.recover", ["url": url])
        await restore()
    }

    override func didMove(toParent parent: UIViewController?) {
        super.didMove(toParent: parent)
        // Popped for good: hand the WebView back instead of letting its process die.
        guard parent == nil, let pooled = live else { return }
        live = nil
        navigator?.pool.recycle(pooled)
    }

    private func install(_ webView: UIView) {
        webView.frame = view.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.insertSubview(webView, aboveSubview: snapshotView)
    }
}
