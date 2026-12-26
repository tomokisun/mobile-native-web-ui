import WebKit

/// What every WebView of the shell shares: origin, assets, handshake and metrics.
@MainActor
final class WebEnvironment {
    let origin: WebOrigin
    let assets: AssetSchemeHandler
    let metrics: Metrics
    let isDevServer: Bool
    /// The routes changed on the dev server.
    var onManifest: ((Manifest) -> Void)?
    var openExternal: (URL) -> Void = { _ in }
    var showDialog: (PageDialog) async -> PageDialog.Reply = { _ in PageDialog.Reply(isConfirmed: false, text: "") }
    /// Set before the first WebView is made.
    var capabilities = ContractCapabilities.versions
    private lazy var handshake = makeHandshake()

    init(webDirectory: URL, devServer: URL?, metrics: Metrics) {
        origin = devServer.map(WebOrigin.init(url:)) ?? .bundle
        assets = AssetSchemeHandler(root: webDirectory)
        isDevServer = devServer != nil
        if isDevServer { assets.filesOrigin = "\(WebOrigin.scheme)://app" }
        self.metrics = metrics
    }

    private func makeHandshake() -> WKUserScript {
        let info = ShellInfo(
            platform: .ios,
            sdkVersion: Shell.version,
            appVersion: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0",
            osVersion: UIDevice.current.systemVersion,
            capabilities: capabilities
        )
        let json = (try? JSONSerialization.data(withJSONObject: info.json)).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        return WKUserScript(source: "window.__MNWUI_SHELL__ = \(json);", injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    /// The defaults from docs/architecture.md (iOSのWKWebView設定).
    func makeWebView(bridge: Bridge, frame: CGRect) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(assets, forURLScheme: WebOrigin.scheme)
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: Bridge.handlerName)
        configuration.userContentController.addUserScript(handshake)
        configuration.dataDetectorTypes = []
        configuration.allowsInlineMediaPlayback = true

        let webView = PlainKeyboardWebView(frame: frame, configuration: configuration)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        // Bars inset the scroll view, as they do for a native list.
        webView.scrollView.contentInsetAdjustmentBehavior = .always
        webView.scrollView.keyboardDismissMode = .interactive
        webView.allowsLinkPreview = false
        webView.allowsBackForwardNavigationGestures = false
        #if DEBUG
        webView.isInspectable = true
        #endif
        bridge.webView = webView
        return webView
    }
}

/// Native text fields have no bar with arrows and a check mark above the keyboard.
private final class PlainKeyboardWebView: WKWebView {
    override var inputAccessoryView: UIView? { nil }
}
