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
    /// Pages loaded before a change are in the old language, and must not be used again.
    private(set) var languageVersion = 0
    var language: ShellLanguage? { didSet { languageVersion += 1 } }

    init(webDirectory: URL, devServer: URL?, language: ShellLanguage?, metrics: Metrics) {
        origin = devServer.map(WebOrigin.init(url:)) ?? .bundle
        assets = AssetSchemeHandler(root: webDirectory)
        isDevServer = devServer != nil
        if isDevServer { assets.filesOrigin = "\(WebOrigin.scheme)://app" }
        self.metrics = metrics
        self.language = language
    }

    private var handshake: WKUserScript {
        let info = ShellInfo(
            platform: .ios,
            sdkVersion: Shell.version,
            appVersion: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0",
            osVersion: UIDevice.current.systemVersion,
            capabilities: capabilities,
            language: language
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

    private var isKeyboardDraggedAway = false
    private var isTyping: Bool { scrollView.subviews.contains(where: \.isFirstResponder) }

    override init(frame: CGRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frame, configuration: configuration)
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(keyboardWillShow), name: UIResponder.keyboardWillShowNotification, object: nil)
        center.addObserver(self, selector: #selector(keyboardWillHide), name: UIResponder.keyboardWillHideNotification, object: nil)
        center.addObserver(self, selector: #selector(keyboardDidHide), name: UIResponder.keyboardDidHideNotification, object: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    @objc private func keyboardWillShow() { isKeyboardDraggedAway = false }

    @objc private func keyboardWillHide() {
        if isTyping, scrollView.isTracking || scrollView.isDecelerating { isKeyboardDraggedAway = true }
    }

    /// The page keeps its field focused when a finger drags the keyboard away. WebKit then opens the keyboard again at the
    /// next tap, wherever that is, and may scroll to the field.
    @objc private func keyboardDidHide() {
        // iOS tells this twice. The first time the page still has the keyboard.
        guard isKeyboardDraggedAway, !isTyping else { return }
        isKeyboardDraggedAway = false
        evaluateJavaScript("document.activeElement?.blur()", in: nil, in: .defaultClient)
    }
}
