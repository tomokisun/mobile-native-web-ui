import WebKit

/// A WKWebView with the web runtime loaded. Each page it loads shows at most one screen;
/// `reuse()` loads a new page for the next one.
@MainActor
final class ScreenWebView: NSObject, BridgeDelegate, WKNavigationDelegate, WKUIDelegate {
    enum State { case loading, warm, claimed, terminated }
    typealias LastCalls = @MainActor (_ method: String, _ params: [String: Any]) async throws -> [String: Any]?

    private static var nextID = 0

    let id: Int
    let webView: WKWebView
    let bridge: Bridge
    let languageVersion: Int
    private(set) var state = State.loading
    private(set) var bundleVersion: String?
    /// Why the page did not load.
    private(set) var failure: String?
    /// The page drew its screen, so its process is known to be responsive.
    private(set) var hasDrawn = false

    /// The screen this WebView was given to. Calls and events go there.
    weak var screen: WebScreenController?
    var onTerminate: ((ScreenWebView) -> Void)?

    private let environment: WebEnvironment
    private var loadedAt = Metrics.now()
    private var isReused = false
    /// The page of the last screen is still loaded.
    private var needsReload = false
    private var isReloadDue = false
    private var isRetired = false
    /// Answers the calls of a page that has lost its screen, until it has nothing more to say.
    private var lastCalls: LastCalls?
    private var timesLeft = 0
    private var callsUnderWay = 0
    private var callsAnswered = 0
    private var warmWaiters: [CheckedContinuation<Void, Never>] = []

    init(environment: WebEnvironment, frame: CGRect) {
        Self.nextID += 1
        id = Self.nextID
        self.environment = environment
        languageVersion = environment.languageVersion
        bridge = Bridge(allowedOrigin: environment.origin)
        webView = environment.makeWebView(bridge: bridge, frame: frame)
        super.init()
        bridge.delegate = self
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.load(URLRequest(url: environment.origin.entry))
        if environment.isDevServer { watchDevServer() }
    }

    /// A dev server can answer with a page that is not the app, and that would never report ready.
    private func watchDevServer() {
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(30))
            guard let self, state == .loading, bundleVersion == nil else { return }
            failure = "\(environment.origin.entry) did not start the app"
            terminated()
        }
    }

    var calls: WebScreenModuleCalls { WebScreenModuleCalls(bridge: bridge) }

    func claim() {
        if state == .warm { state = .claimed }
    }

    /// Returns once the runtime is evaluated, or once the process has died.
    func waitUntilWarm() async {
        guard state == .loading else { return }
        reload()
        await withCheckedContinuation { warmWaiters.append($0) }
    }

    func snapshot() async -> UIImage? {
        await withCheckedContinuation { continuation in
            webView.takeSnapshot(with: nil) { image, _ in continuation.resume(returning: image) }
        }
    }

    /// Takes the page from its screen. What it sent before can still be on its way here, and the answer may bring the
    /// next call: first a change of the shared data, then word of it to the other screens. The page goes on until it has
    /// all its answers and asks for nothing more, or until it takes too long.
    func leave(_ answer: @escaping LastCalls) {
        guard state == .claimed, hasDrawn else { return }
        screen = nil
        onTerminate = nil
        lastCalls = answer
        timesLeft += 1
        let time = timesLeft
        Task { [weak self] in
            while let answered = await self?.answerCalls() {
                // The page answers in turn, so what it sent before is here by then.
                guard let calls = self?.calls, (try? await calls.captureState()) != nil else { break }
                guard let self, callsUnderWay > 0 || callsAnswered != answered else { break }
            }
            self?.left(time)
        }
        // Holds this WebView until then, because nobody else may.
        Task {
            try? await Task.sleep(for: .seconds(1))
            left(time)
        }
    }

    /// Returns how many calls it has answered once none is waiting. Nil when the page took too long.
    private func answerCalls() async -> Int? {
        while callsUnderWay > 0, lastCalls != nil { try? await Task.sleep(for: .milliseconds(5)) }
        return lastCalls == nil ? nil : callsAnswered
    }

    private func left(_ time: Int) {
        guard time == timesLeft, lastCalls != nil else { return }
        lastCalls = nil
        if isRetired { dispose() } else if isReloadDue { reload() }
    }

    /// Ends the page, as soon as it has nothing more to say.
    func retire() {
        guard lastCalls != nil else { return dispose() }
        isRetired = true
        webView.removeFromSuperview()
    }

    /// Loads the runtime again for another screen. Launching a WebContent process takes most of a
    /// warm-up, and this keeps the process. The new page starts clean; what outlives a page is reset here.
    func reuse(after delay: Duration) {
        state = .loading
        hasDrawn = false
        isReused = true
        screen = nil
        onTerminate = nil
        webView.endEditing(true)
        let scrollView = webView.scrollView
        scrollView.refreshControl = nil
        scrollView.alwaysBounceVertical = false
        scrollView.bounces = true
        scrollView.setContentOffset(.zero, animated: false)
        needsReload = true
        guard delay > .zero else { return reload() }
        Task { [weak self] in
            try? await Task.sleep(for: delay)
            self?.reload()
        }
    }

    private func reload() {
        isReloadDue = true
        guard needsReload, state == .loading, lastCalls == nil else { return }
        needsReload = false
        isReloadDue = false
        loadedAt = Metrics.now()
        webView.evaluateJavaScript("sessionStorage.clear(); window.name = ''", completionHandler: nil)
        webView.load(URLRequest(url: environment.origin.entry))
    }

    /// Also breaks the retain cycle WKUserContentController holds on the bridge.
    func dispose() {
        state = .terminated
        onTerminate = nil
        lastCalls = nil
        resumeWaiters()
        webView.configuration.userContentController.removeAllScriptMessageHandlers()
        webView.navigationDelegate = nil
        webView.stopLoading()
        webView.removeFromSuperview()
    }

    private func resumeWaiters() {
        let waiters = warmWaiters
        warmWaiters = []
        waiters.forEach { $0.resume() }
    }

    private func terminated() {
        guard state != .terminated else { return }
        state = .terminated
        environment.metrics.mark("webview.terminated", ["wv": id], screen: screen?.handle)
        resumeWaiters()
        onTerminate?(self)
    }

    // MARK: BridgeDelegate

    func bridge(_ bridge: Bridge, call method: String, params: [String: Any]) async throws -> [String: Any]? {
        callsUnderWay += 1
        defer {
            callsUnderWay -= 1
            callsAnswered += 1
        }
        if let screen { return try await screen.handleCall(method, params) }
        if let lastCalls { return try await lastCalls(method, params) }
        // The page of the closed screen runs until the next one replaces it.
        if isReused, state == .loading { throw BridgeError(code: "screen_closed", message: method) }
        throw BridgeError(code: "no_screen", message: "the WebView is not showing a screen")
    }

    func bridge(_ bridge: Bridge, event topic: String, payload: [String: Any]) {
        guard let event = try? WebEvent(topic: topic, payload: payload) else { return }
        switch event {
        case .runtimeReady(let ready):
            // The page reloaded itself, as the dev server asks it to. The screen on it is gone.
            if state == .claimed { return terminated() }
            state = .warm
            bundleVersion = ready.bundleVersion
            environment.metrics.mark("webview.warm", ["wv": id, "ms": Metrics.now() - loadedAt, "reused": isReused])
            resumeWaiters()
        case .devManifest(let manifest):
            environment.onManifest?(manifest)
        case .appMark(let mark):
            environment.metrics.mark(mark.name, ["wv": id, "data": mark.data ?? NSNull()], screen: screen?.handle, at: mark.at)
        case .runtimeError(let error):
            environment.metrics.mark("runtime.error", [
                "wv": id, "error": error.name ?? "Error", "message": error.message, "stack": error.stack ?? "",
            ], screen: screen?.handle)
        case .screenReady:
            hasDrawn = true
            screen?.handleEvent(event)
        default:
            screen?.handleEvent(event)
        }
    }

    // MARK: WKNavigationDelegate

    /// The runtime page is the only document. Links to a route open like any screen; the rest opens outside.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if action.targetFrame?.isMainFrame == false { return .allow }
        guard environment.origin.contains(url) else {
            environment.openExternal(url)
            return .cancel
        }
        if action.targetFrame != nil {
            if state == .loading { return .allow }
            // A form nobody handles would replace the runtime.
            if [.formSubmitted, .formResubmitted].contains(action.navigationType) { return .cancel }
            let staysHere = url.withoutFragment == webView.url?.withoutFragment
            if staysHere, url.fragment() != nil || action.navigationType != .linkActivated { return .allow }
        }
        screen?.openLink(url)
        return .cancel
    }

    /// A spare that reloads itself cannot take a screen until it is through.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if state == .warm { state = .loading }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failure = "\(environment.origin.entry): \(error.localizedDescription)"
        environment.metrics.mark("webview.loadFailed", ["wv": id, "message": error.localizedDescription], screen: screen?.handle)
        terminated()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        terminated()
    }

    // MARK: WKUIDelegate

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        _ = await environment.showDialog(PageDialog(message: message, kind: .alert))
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await environment.showDialog(PageDialog(message: message, kind: .confirm)).isConfirmed
    }

    func webView(
        _ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo
    ) async -> String? {
        let reply = await environment.showDialog(PageDialog(message: prompt, kind: .prompt(defaultText ?? "")))
        return reply.isConfirmed ? reply.text : nil
    }

    /// The system still asks the user the first time the app uses the camera or the microphone.
    func webView(
        _ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin, initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType
    ) async -> WKPermissionDecision {
        let purposes = switch type {
        case .camera: [Purpose.camera]
        case .microphone: [Purpose.microphone]
        default: [Purpose.camera, Purpose.microphone]
        }
        let isExplained = purposes.allSatisfy { (try? Purpose.require($0)) != nil }
        return environment.origin.matches(origin) && isExplained ? .grant : .deny
    }
}

private extension URL {
    var withoutFragment: String { absoluteString.components(separatedBy: "#")[0] }
}
