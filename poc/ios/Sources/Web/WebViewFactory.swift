import WebKit

/// Builds WKWebViews with the defaults from docs/architecture.md (iOSのWKWebView設定).
@MainActor
enum WebViewFactory {
    private static let schemeHandler = AssetSchemeHandler()

    static func make(bridge: Bridge, frame: CGRect) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(schemeHandler, forURLScheme: AssetSchemeHandler.scheme)
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: Bridge.handlerName)
        configuration.suppressesIncrementalRendering = false
        configuration.dataDetectorTypes = []

        let webView = WKWebView(frame: frame, configuration: configuration)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.allowsLinkPreview = false
        webView.allowsBackForwardNavigationGestures = false
        #if DEBUG
        webView.isInspectable = true
        #endif
        bridge.webView = webView
        return webView
    }

    /// Breaks the retain cycle WKUserContentController holds on the bridge.
    static func tearDown(_ webView: WKWebView) {
        webView.configuration.userContentController.removeAllScriptMessageHandlers()
        webView.navigationDelegate = nil
        webView.removeFromSuperview()
    }
}
