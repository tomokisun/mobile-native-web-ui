import WebKit

/// A WKWebView that has loaded the web runtime, plus its bridge and lifecycle timestamps.
@MainActor
final class PooledWebView: NSObject, BridgeDelegate, WKNavigationDelegate {
    enum State { case loading, warm, rendered, terminated }

    let id: Int
    let webView: WKWebView
    let bridge = Bridge()
    private(set) var state: State = .loading
    private(set) var createdAt = Metrics.now()
    /// When the page's navigation started, on the native clock: splits warm-up into process launch and page load.
    private(set) var pageStartedAt: Double?

    /// Called when the runtime posts `runtime.ready`.
    var onWarm: ((PooledWebView) -> Void)?
    /// Called when the WebContent process dies.
    var onTerminate: ((PooledWebView) -> Void)?
    /// Receives web → native calls once the WebView is showing a screen.
    weak var callHandler: ScreenCallHandler?

    private var warmWaiters: [CheckedContinuation<Void, Never>] = []
    private static var nextID = 0

    init(frame: CGRect) {
        Self.nextID += 1
        id = Self.nextID
        webView = WebViewFactory.make(bridge: bridge, frame: frame)
        super.init()
        bridge.delegate = self
        webView.navigationDelegate = self
        Metrics.shared.mark("webview.create", ["wv": id])
        webView.load(URLRequest(url: AssetSchemeHandler.entry))
    }

    func waitUntilWarm() async {
        if state != .loading { return }
        await withCheckedContinuation { warmWaiters.append($0) }
    }

    /// Asks the runtime to draw `url`; resolves when the first frame is presented.
    func render(url: String, state restored: [String: Any]? = nil) async throws -> [String: Any] {
        var params: [String: Any] = ["url": url]
        if let restored { params["state"] = restored }
        let result = try await bridge.call("screen", "render", params)
        state = .rendered
        return result
    }

    func captureState() async -> [String: Any]? {
        try? await bridge.call("screen", "captureState")
    }

    func snapshot() async -> UIImage? {
        await withCheckedContinuation { continuation in
            webView.takeSnapshot(with: nil) { image, _ in continuation.resume(returning: image) }
        }
    }

    /// Loads the runtime again in the same WebContent process: a fresh page without the cost of
    /// launching a process. Nothing of the previous screen survives the navigation.
    func reload() {
        state = .loading
        createdAt = Metrics.now()
        callHandler = nil
        webView.alpha = 1
        webView.scrollView.contentOffset = .zero
        Metrics.shared.mark("webview.reload", ["wv": id])
        webView.load(URLRequest(url: AssetSchemeHandler.entry))
    }

    func dispose() {
        WebViewFactory.tearDown(webView)
        Metrics.shared.mark("webview.dispose", ["wv": id])
    }

    // MARK: BridgeDelegate

    func bridge(_ bridge: Bridge, didReceiveCall module: String, method: String, params: [String: Any]) async throws -> Any? {
        guard let callHandler else { throw BridgeError.remote(code: "no_screen", message: "WebView is not attached to a screen") }
        return try await callHandler.handleCall(module: module, method: method, params: params, from: self)
    }

    func bridge(_ bridge: Bridge, didReceiveEvent topic: String, payload: [String: Any]) {
        switch topic {
        case "runtime.ready":
            state = .warm
            pageStartedAt = payload["timeOrigin"] as? Double
            Metrics.shared.mark("webview.warm", ["wv": id, "ms": Metrics.now() - createdAt])
            onWarm?(self)
            warmWaiters.forEach { $0.resume() }
            warmWaiters.removeAll()
        case "screen.ready":
            Metrics.shared.mark("screen.ready.web", payload.merging(["wv": id] as [String: Any]) { web, _ in web })
        default:
            Metrics.shared.mark("event.\(topic)", payload)
        }
    }

    // MARK: WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Metrics.shared.mark("webview.didFinish", ["wv": id, "ms": Metrics.now() - createdAt])
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        state = .terminated
        Metrics.shared.mark("webview.terminated", ["wv": id])
        warmWaiters.forEach { $0.resume() }
        warmWaiters.removeAll()
        onTerminate?(self)
    }
}

@MainActor
protocol ScreenCallHandler: AnyObject {
    func handleCall(module: String, method: String, params: [String: Any], from: PooledWebView) async throws -> Any?
}
