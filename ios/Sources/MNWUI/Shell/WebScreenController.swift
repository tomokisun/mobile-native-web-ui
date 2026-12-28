import UIKit

/// A screen drawn by React. It owns a WebView while it is in the live window; outside it
/// keeps a snapshot and the state to draw the same screen again.
@MainActor
final class WebScreenController: UIViewController, UIScrollViewDelegate {
    enum Phase { case idle, loading, ready, hibernated, failed }

    let handle: ScreenHandle
    private let shell: Shell
    private var staticOptions: ScreenOptions
    private var dynamicOptions: ScreenOptions?
    private(set) var phase = Phase.idle
    /// The web started, but its loader failed. That is the server or the network, not the bundle.
    private(set) var didLoaderFail = false
    /// The skeleton is up while the loader still runs.
    var onFallback: (() -> Void)?
    private(set) var webView: ScreenWebView?
    /// False once the screen left its stack for good.
    private(set) var isOpen = true

    private(set) var state: ScreenState?
    private var coverSnapshot: UIImage?
    /// Distance scrolled from the top while on screen. Off screen the bars, and with them
    /// `window.scrollY`, come out different.
    private var coveredScroll: CGFloat?
    /// Set when the WebView was restored off screen, until the screen comes back into view.
    private var restoredScroll: CGFloat?
    /// The position a restored page keeps until it has settled on screen or a finger takes over.
    private var heldScroll: CGFloat?
    private var isHolding = false
    private var holding: Task<Void, Never>?
    /// Checks in a row that found the page where it belongs.
    private var steadyChecks = 0
    /// The page starts at its top and the user has not touched it yet.
    private var startsAtTop = true
    private var isMovingToTop = false
    private var wantsLive = true
    private var generation = 0
    private var crashes: [Date] = []
    private var readyWaiters: [CheckedContinuation<Void, Never>] = []

    private let snapshotView = UIImageView()
    /// Where the WebView ends: at the keyboard while the screen is in view.
    private var pageBottom: NSLayoutConstraint?
    private var followsKeyboard = false
    /// The text field the user went to last.
    private var typing = TypingPayload(inBar: false, movesPage: false)
    /// Where the page is, and how long it stays there when WebKit scrolls to a field in a bar.
    private var pagePosition: CGFloat = 0
    private var staysUntil = ContinuousClock.now
    private var isPlacing = false
    /// How far the keyboard has moved the page.
    private var keyboardShift: CGFloat = 0
    /// Where the page was when the keyboard closed.
    private var keptPosition: (y: CGFloat, until: ContinuousClock.Instant)?
    private var beforeLayout: (frame: CGRect, end: CGFloat, offset: CGFloat)?
    private let spinner = UIActivityIndicatorView(style: .medium)
    private var errorView: UIView?
    /// What the page looked like when it left the screen. WebKit gives up the drawn page of a hidden
    /// WebView, so this shows through from below until the page is drawn again.
    private var lastLook: UIView?
    private var lastLookStyle = UIUserInterfaceStyle.unspecified
    /// The page's own background in light and dark, kept while the screen has no WebView.
    private var pageBackgrounds: [UIUserInterfaceStyle: UIColor] = [:]
    private var isOffScreen = false
    private var isConfirming = false
    /// The finger is on something in the page that moves sideways.
    private(set) var isPanning = false
    private var spinnerTask: Task<Void, Never>?

    var options: ScreenOptions { dynamicOptions.map(staticOptions.merging) ?? staticOptions }

    /// With `restored`, the screen starts hibernated and draws that state once it is needed.
    init(handle: ScreenHandle, options: ScreenOptions, shell: Shell, restored: ScreenState? = nil) {
        self.handle = handle
        self.shell = shell
        staticOptions = options
        state = restored
        phase = restored == nil ? .idle : .hibernated
        super.init(nibName: nil, bundle: nil)
        screenHandle = handle
        // UIKit reads this once, when the screen is pushed.
        hidesBottomBarWhenPushed = options.tabBarHidden ?? false
        applyOptions()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    // MARK: View

    override func viewDidLoad() {
        super.viewDidLoad()
        snapshotView.frame = view.bounds
        snapshotView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        snapshotView.contentMode = .top
        view.addSubview(snapshotView)
        view.keyboardLayoutGuide.usesBottomSafeArea = false
        spinner.hidesWhenStopped = true
        spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(spinner)
        NSLayoutConstraint.activate([
            spinner.centerXAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
        ])
        applyBackground()
        installWebView()
        updateSpinner()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        deliver(.screenAppear)
    }

    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        installWebView()
        isOffScreen = false
        // A picture of the page at another width would not line up with it.
        if snapshotView.image?.size.width != view.bounds.width { snapshotView.image = nil }
        if lastLook?.bounds.size != view.bounds.size || lastLookStyle != traitCollection.userInterfaceStyle { removeLastLook() }
        // The bars are in place now, so the same distance from the top lands on the same content.
        if let restoredScroll {
            view.layoutIfNeeded()
            hold(restoredScroll)
        }
        restoredScroll = nil
        keepAtTop()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        followKeyboard(true)
        coveredScroll = nil
        if let heldScroll { hold(heldScroll) }
        removeLastLookOnceDrawn()
        coverSnapshot = nil
        shell.focusVisibleScreen()
        // VoiceOver starts at the top of the new screen, as after any native push.
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        // One that is still in place means that the page is not drawn yet. Only another tab takes the
        // screen away as it is; under a push or a modal `prepareToBeCovered` has it, without
        // blocking the animation.
        if phase == .ready, lastLook == nil, navigationController?.topViewController === self, navigationController?.presentedViewController == nil {
            lastLook = webView?.webView.snapshotView(afterScreenUpdates: false)
            lastLookStyle = traitCollection.userInterfaceStyle
        }
        if phase == .ready, let scrollView = webView?.webView.scrollView {
            coveredScroll = heldScroll ?? max(0, scrollView.contentOffset.y + scrollView.adjustedContentInset.top - keyboardShift)
        }
        // The page may not have reached it yet, so it is held again when the screen comes back.
        restoredScroll = heldScroll
        heldScroll = nil
        shell.blur(self)
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        followKeyboard(false)
        isOffScreen = true
        placeLastLook()
        deliver(.screenDisappear)
    }

    /// WebKit lays a page out as if the keyboard were not there, so a bar at its bottom would be behind it
    /// or, once the page scrolls, anywhere above. A page that ends at the keyboard has none of this, and
    /// follows a finger that drags the keyboard away. The keyboard of another screen is not for this one.
    private func followKeyboard(_ follows: Bool) {
        guard follows != followsKeyboard else { return }
        followsKeyboard = follows
        constrainPageBottom()
        // The screen left with its keyboard open.
        if !follows, keyboardShift > 0, let scrollView = webView?.webView.scrollView {
            scrollView.contentOffset.y = max(-scrollView.adjustedContentInset.top, scrollView.contentOffset.y - keyboardShift)
        }
        keyboardShift = 0
    }

    private func constrainPageBottom() {
        pageBottom?.isActive = false
        pageBottom = nil
        guard let content = webView?.webView, content.superview === view else { return }
        pageBottom = content.bottomAnchor.constraint(equalTo: followsKeyboard ? view.keyboardLayoutGuide.topAnchor : view.bottomAnchor)
        pageBottom?.isActive = true
    }

    /// Where the part of the page ends that no bar and no keyboard covers.
    private var pageEnd: CGFloat {
        min(webView?.webView.frame.maxY ?? .infinity, view.bounds.maxY - view.safeAreaInsets.bottom)
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        staysUntil = ContinuousClock.now
    }

    override func viewWillLayoutSubviews() {
        super.viewWillLayoutSubviews()
        beforeLayout = webView.map { ($0.webView.frame, pageEnd, $0.webView.scrollView.contentOffset.y) }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard let before = beforeLayout, let content = webView?.webView else { return }
        guard before.frame.width == content.frame.width else {
            // The page ends somewhere else at another width.
            keptPosition = nil
            return
        }
        let scrollView = content.scrollView
        let isMoved = moveWithKeyboard(before.end - pageEnd, from: before.offset)
        if content.frame.maxY < before.frame.maxY {
            keptPosition = nil
        } else if content.frame.maxY > before.frame.maxY, !scrollView.isTracking {
            let position = isMoved ? scrollView.contentOffset.y : max(before.offset, keptPosition?.y ?? before.offset)
            keptPosition = (position, ContinuousClock.now + .seconds(10))
            keepEnd(scrollView)
        }
    }

    /// The page gets its bottom inset back only after the keyboard has made room for it. In between its end is
    /// higher up, and a page at its end is moved there.
    private func keepEnd(_ scrollView: UIScrollView) {
        guard let keptPosition, ContinuousClock.now < keptPosition.until, !isPlacing, !scrollView.isTracking, !scrollView.isDecelerating else { return }
        let end = scrollView.contentSize.height - scrollView.bounds.height
        if keptPosition.y > end, abs(scrollView.contentOffset.y - end) < 1 { place(scrollView, at: keptPosition.y) }
    }

    /// Moves the page as far as the keyboard moves the bar in which the user types, so that the lines above
    /// the bar stay there. UIKit lays the view out in the animation of the keyboard, which this is then part of.
    private func moveWithKeyboard(_ distance: CGFloat, from offset: CGFloat) -> Bool {
        guard abs(distance) > 0.5, followsKeyboard, let scrollView = webView?.webView.scrollView else { return false }
        // A finger that drags the keyboard away moves the page itself.
        if scrollView.isTracking { keyboardShift = 0 }
        guard !scrollView.isTracking, distance > 0 ? typing.movesPage : keyboardShift > 0 else { return false }
        let shift = max(distance, -keyboardShift)
        keyboardShift += shift
        heldScroll = nil
        startsAtTop = false
        if distance > 0 { stay() }
        place(scrollView, at: offset + shift)
        return true
    }

    /// WebKit waits for the keyboard and for its page before it scrolls, which takes seconds on a slow device.
    private func stay() {
        staysUntil = ContinuousClock.now + (typing.inBar ? .seconds(10) : .zero)
    }

    private func place(_ scrollView: UIScrollView, at position: CGFloat) {
        isPlacing = true
        defer { isPlacing = false }
        scrollView.contentOffset.y = max(-scrollView.adjustedContentInset.top, min(position, scrollView.contentSize.height - pageEnd))
        pagePosition = scrollView.contentOffset.y
    }

    /// WebKit scrolls to the middle of the screen when the keyboard comes, also to a field in a bar. It is the
    /// one that scrolls in an animation of UIKit; the page and a finger do not. Undone within that
    /// animation, nothing of it is seen.
    private func undoScrollToField(_ scrollView: UIScrollView) {
        guard !isPlacing else { return }
        if UIView.inheritedAnimationDuration > 0, ContinuousClock.now < staysUntil, followsKeyboard, !scrollView.isTracking {
            place(scrollView, at: pagePosition)
        } else {
            pagePosition = scrollView.contentOffset.y
        }
    }

    // MARK: Drawing

    /// Draws the screen into a spare WebView. Does nothing while it is drawn or being drawn.
    func load() {
        guard isOpen, phase != .loading, phase != .ready else { return }
        let restoring = phase == .hibernated
        phase = .loading
        isPanning = false
        didLoaderFail = false
        handle.missedSessionChange = false
        generation += 1
        let current = generation
        hideError()
        updateSpinner()
        Task { await draw(current, restoring: restoring) }
    }

    private func draw(_ current: Int, restoring: Bool) async {
        let started = Metrics.now()
        do {
            let (taken, hit) = try await shell.pool.take()
            guard isOpen, generation == current else { return shell.pool.release(taken) }
            adopt(taken)
            let result = try await taken.calls.render(RenderParams(
                screenId: handle.id, url: handle.url, presentation: handle.presentation, state: state, store: shell.store.values,
                online: shell.connectivity.isOnline
            ))
            guard generation == current else { return }
            finish(phase: .ready, restoring: restoring)
            shell.metrics.mark(restoring ? "screen.restore" : "screen.render", [
                "wv": taken.id, "hit": hit, "ms": Metrics.now() - started, "frameVia": result.frameVia.rawValue,
                "receivedAt": result.receivedAt, "committedAt": result.committedAt, "readyAt": result.readyAt,
            ], screen: handle)
            if !wantsLive { await hibernate() }
        } catch {
            guard generation == current else { return }
            didLoaderFail = (error as? BridgeError)?.code == "loader_failed"
            fail((error as? BridgeError)?.code ?? "other", (error as? BridgeError).map { "\($0.code): \($0.message)" } ?? error.localizedDescription)
        }
    }

    private func adopt(_ taken: ScreenWebView) {
        webView = taken
        typing = TypingPayload(inBar: false, movesPage: false)
        keyboardShift = 0
        keptPosition = nil
        startsAtTop = (state?.scrollY ?? 0) <= 0
        taken.screen = self
        taken.onTerminate = { [weak self] _ in self?.recover() }
        if isViewLoaded { installWebView() } else { shell.pool.park(taken) }
    }

    private func finish(phase next: Phase, restoring: Bool = false) {
        phase = next
        updateSpinner()
        if next == .ready {
            snapshotView.image = nil
            applyScrollOptions()
            if restoring, let state {
                let scroll = CGFloat(state.scrollY)
                if viewIfLoaded?.window == nil { restoredScroll = scroll } else { hold(scroll) }
            }
            keepAtTop()
            let events = handle.pendingEvents
            handle.pendingEvents = []
            handle.missedSessionChange = false
            events.forEach { webView?.bridge.send($0) }
        }
        resumeWaiters()
    }

    /// Returns when the screen is drawn or has failed, or after `timeout`. True when it was in time.
    func waitUntilSettled(timeout: Duration) async -> Bool {
        guard phase == .loading else { return true }
        let timer = Task { [weak self] in
            try await Task.sleep(for: timeout)
            self?.resumeWaiters()
        }
        await withCheckedContinuation { readyWaiters.append($0) }
        timer.cancel()
        return phase != .loading
    }

    private func resumeWaiters() {
        let waiters = readyWaiters
        readyWaiters = []
        waiters.forEach { $0.resume() }
    }

    /// Below the page, once that is off screen.
    private func placeLastLook() {
        guard isOffScreen, phase == .ready else { return }
        if lastLook == nil, let coverSnapshot, coverSnapshot.size.width == view.bounds.width {
            lastLook = UIImageView(image: coverSnapshot)
            lastLook?.frame = view.bounds
            lastLook?.contentMode = .top
            lastLookStyle = traitCollection.userInterfaceStyle
        }
        if let lastLook { view.insertSubview(lastLook, aboveSubview: snapshotView) }
    }

    private func removeLastLook() {
        lastLook?.removeFromSuperview()
        lastLook = nil
    }

    private func removeLastLookOnceDrawn() {
        guard let look = lastLook, let page = webView?.webView else { return removeLastLook() }
        Task {
            // The second frame starts after the first one was handed to the screen.
            _ = try? await page.callAsyncJavaScript(
                "await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))", contentWorld: .defaultClient
            )
            if lastLook === look, viewIfLoaded?.window != nil { removeLastLook() }
        }
    }

    /// WebKit stops drawing a page that leaves the window and takes a while to start again, so the
    /// WebView stays parked until this view is in the window too.
    private func installWebView() {
        guard let webView, webView.webView.superview !== view else { return }
        let content = webView.webView
        guard view.window != nil else {
            if content.window == nil { shell.pool.park(webView) }
            setContentScrollView(content.scrollView)
            return
        }
        // The constraints apply later, and WebKit would lay the page out twice.
        content.frame = view.bounds
        content.translatesAutoresizingMaskIntoConstraints = false
        content.scrollView.scrollsToTop = true
        view.insertSubview(content, aboveSubview: snapshotView)
        NSLayoutConstraint.activate([
            content.topAnchor.constraint(equalTo: view.topAnchor),
            content.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            content.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        constrainPageBottom()
        // Drives large title collapse, scroll edge effects and tap-to-top.
        setContentScrollView(content.scrollView)
        content.scrollView.delegate = self
        applyScrollOptions()
        keepAtTop()
    }

    /// A spare is loaded under other bars than the screen it ends up in, and WebKit keeps the
    /// offset from then. Offsets past the first line are the page's own doing and stay.
    private func keepAtTop() {
        guard startsAtTop, !isMovingToTop, viewIfLoaded?.window != nil, let scrollView = webView?.webView.scrollView, !scrollView.isDragging else { return }
        // Both steps below scroll and change insets themselves.
        isMovingToTop = true
        defer { isMovingToTop = false }
        // A bar that was laid out over a scrolled page comes up with its large title closed.
        if options.largeTitle == true, scrollView.contentOffset.y <= 0, let bar = navigationController?.navigationBar, bar.frame.height < 60 { bar.sizeToFit() }
        let top = -scrollView.adjustedContentInset.top
        if scrollView.contentOffset.y > top, scrollView.contentOffset.y <= 0 { scrollView.contentOffset.y = top }
    }

    /// Keeps the page at `scroll` until it has stayed there for a while. On a slow device the
    /// page can get its full height, and WebKit its bars, long after the screen is in view.
    private func hold(_ scroll: CGFloat) {
        guard scroll > 0 else { return }
        heldScroll = scroll
        steadyChecks = 0
        holdScroll()
        holding?.cancel()
        holding = Task { [weak self] in
            // The page may have become shorter for good, so this ends.
            for _ in 0..<50 {
                try? await Task.sleep(for: .milliseconds(100))
                guard !Task.isCancelled, let self, heldScroll != nil else { return }
                steadyChecks += 1
                holdScroll()
                if steadyChecks == 5 { break }
            }
            self?.heldScroll = nil
        }
    }

    /// Without the bars a short page fits its view, so WebKit moves it to the top while it is
    /// restored off screen, and tells so when the page is back.
    private func holdScroll() {
        guard let heldScroll, !isHolding, viewIfLoaded?.window != nil, let scrollView = webView?.webView.scrollView, !scrollView.isDragging else { return }
        isHolding = true
        defer { isHolding = false }
        let inset = scrollView.adjustedContentInset
        let end = max(-inset.top, scrollView.contentSize.height + inset.bottom - scrollView.bounds.height)
        let position = min(heldScroll - inset.top, end)
        if position < heldScroll - inset.top - 0.5 { steadyChecks = 0 }
        guard abs(scrollView.contentOffset.y - position) > 0.5 else { return }
        steadyChecks = 0
        scrollView.contentOffset.y = position
    }

    private func keepPosition() {
        holdScroll()
        keepAtTop()
    }

    func scrollViewDidChangeAdjustedContentInset(_ scrollView: UIScrollView) {
        keepEnd(scrollView)
        keepPosition()
    }

    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        undoScrollToField(scrollView)
        keepEnd(scrollView)
        keepPosition()
    }
    func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {
        startsAtTop = false
        staysUntil = ContinuousClock.now
        keptPosition = nil
        heldScroll = nil
        removeLastLook()
    }

    func scrollViewShouldScrollToTop(_ scrollView: UIScrollView) -> Bool {
        heldScroll = nil
        staysUntil = ContinuousClock.now
        keptPosition = nil
        return true
    }

    // MARK: Live window

    func setWantsLive(_ live: Bool) {
        let wasLive = wantsLive
        wantsLive = live
        if live {
            // A failed screen in view keeps its retry button. It loads again when the user comes back to it.
            if phase != .failed || !wasLive { load() }
        } else if phase == .ready {
            Task { await hibernate() }
        }
    }

    /// Its data may be within reach now.
    func reconnected() {
        if phase == .failed, didLoaderFail, wantsLive { load() }
    }

    /// Taken while still on screen, because an off-screen WebView can come out blank.
    func prepareToBeCovered() {
        guard phase == .ready, let webView else { return }
        Task {
            let snapshot = await webView.snapshot()
            // Once released, the WebView may already belong to another screen.
            guard self.webView === webView else { return }
            coverSnapshot = snapshot
            placeLastLook()
            guard let captured = try? await webView.calls.captureState(), self.webView === webView else { return }
            state = captured
        }
    }

    private func hibernate() async {
        guard phase == .ready, let current = webView else { return }
        if let captured = try? await current.calls.captureState() { state = captured }
        // The user may have come back while the state was captured.
        guard !wantsLive, phase == .ready, webView === current else { return }
        snapshotView.image = coverSnapshot
        coverSnapshot = nil
        if let coveredScroll { state?.scrollY = coveredScroll }
        phase = .hibernated
        detach()
        shell.metrics.mark("screen.hibernate", ["wv": current.id], screen: handle)
    }

    private func detach() {
        removeLastLook()
        guard let current = webView else { return }
        webView = nil
        pageBottom = nil
        shell.offline.release(handle.id)
        current.webView.scrollView.delegate = nil
        let session = shell.sessions
        shell.pool.release(current) { [weak shell = self.shell, handle = self.handle] method, params in
            // The next user must not get what the last one did.
            guard let shell, shell.sessions == session, shell.outlivesScreen(method) else { throw BridgeError(code: "screen_closed", message: method) }
            return try await shell.dispatch(method, params, from: handle)
        }
    }

    /// The WebContent process died: draw the same screen again from the last known state.
    private func recover() {
        generation += 1
        detach()
        let now = Date()
        // Every change of the code may reload the page of a dev server.
        crashes = shell.configuration.devServer == nil ? crashes.filter { now.timeIntervalSince($0) < 30 } + [now] : []
        shell.metrics.mark("screen.recover", ["crashes": crashes.count, "visible": shell.visibleScreen === self], screen: handle)
        guard crashes.count <= 3 else { return fail("crashed", "the web content process keeps crashing") }
        phase = .hibernated
        if wantsLive { load() }
    }

    /// Draws the screen again, in the new language and where it was.
    func languageChanged(options: ScreenOptions) {
        staticOptions = options
        applyOptions()
        // What it looked like is in the old language too.
        coverSnapshot = nil
        switch phase {
        case .ready: Task { await redraw() }
        case .loading, .failed: restart()
        case .idle, .hibernated: snapshotView.image = nil
        }
    }

    private func redraw() async {
        guard let current = webView else { return }
        if let captured = try? await current.calls.captureState() { state = captured }
        // The page stays in view until the next one is drawn.
        let look = viewIfLoaded?.window == nil ? nil : await current.snapshot()
        guard phase == .ready, webView === current else { return }
        snapshotView.image = look
        restart()
    }

    private func restart() {
        generation += 1
        detach()
        phase = state == nil ? .idle : .hibernated
        if wantsLive { load() }
    }

    /// The screen left the stack for good.
    func close() {
        isOpen = false
        generation += 1
        detach()
        spinnerTask?.cancel()
        resumeWaiters()
    }

    // MARK: Bridge

    func handleCall(_ method: String, _ params: [String: Any]) async throws -> [String: Any]? {
        try await shell.dispatch(method, params, from: handle)
    }

    func handleEvent(_ event: WebEvent) {
        switch event {
        case .screenFallback:
            spinnerTask?.cancel()
            spinner.stopAnimating()
            onFallback?()
        case .screenBackground(let background):
            pageBackgrounds[background.dark ? .dark : .light] = UIColor(hex: background.color)
            if isViewLoaded { applyBackground() }
        case .screenState(let next):
            state = next
            shell.stateChanged()
        case .screenKeyboard:
            stay()
            // WebKit opens the keyboard for a field the user touched, or once the page is the first responder.
            if shell.visibleScreen === self { webView?.webView.becomeFirstResponder() }
        case .screenTyping(let next):
            typing = next
            pagePosition = webView?.webView.scrollView.contentOffset.y ?? 0
            stay()
        case .screenFailed(let error):
            fail("component_error", error.message, error)
        case .screenPan(let pan):
            isPanning = pan.active
            (navigationController as? StackController)?.applyGuard()
        default:
            break
        }
    }

    /// A plain link in the page.
    func openLink(_ url: URL) {
        let route = url.path(percentEncoded: true) + (url.query(percentEncoded: true).map { "?" + $0 } ?? "")
        Task { _ = try? await shell.open(OpenParams(url: route), from: handle, forcePresent: false) }
    }

    /// Sends an event now, or as soon as the screen is drawn.
    func deliver(_ event: NativeEvent) {
        var isAwaited = false
        // The loader may be waiting for this very data.
        if case .storeQueryChanged = event { isAwaited = phase == .loading }
        if phase == .ready || isAwaited, let webView { return webView.bridge.send(event) }
        if case .sessionChanged = event { handle.missedSessionChange = true }
        handle.pendingEvents.append(event)
    }

    /// Asks the web whether the screen may close.
    func confirmBack() async -> Bool {
        guard handle.guarded, phase == .ready, let webView else { return true }
        // The page is still asking about the last time.
        guard !isConfirming else { return false }
        isConfirming = true
        defer { isConfirming = false }
        return (try? await webView.calls.confirmBack().allow) ?? true
    }

    // MARK: Options

    func setOptions(_ next: ScreenOptions) {
        dynamicOptions = dynamicOptions?.merging(next) ?? next
        applyOptions()
        if isViewLoaded {
            applyBackground()
            applyScrollOptions()
        }
        if let stack = navigationController as? StackController { stack.optionsChanged(for: self) }
    }

    private func applyOptions() {
        let options = options
        navigationItem.title = options.title
        navigationItem.largeTitleDisplayMode = options.largeTitle == true ? .always : .never
        navigationItem.backButtonTitle = options.backTitle
        navigationItem.leftBarButtonItems = options.leftButtons?.map(barItem)
        // UIKit lays right items out from the edge inwards.
        navigationItem.rightBarButtonItems = options.rightButtons?.reversed().map(barItem)
    }

    private func barItem(_ button: BarButton) -> UIBarButtonItem {
        let image = button.systemIcon.flatMap { UIImage(systemName: $0) }
        let item = UIBarButtonItem(
            title: button.title, image: image,
            primaryAction: button.menu == nil ? UIAction { [weak self] _ in self?.deliver(.screenButtonPress(ButtonPressPayload(id: button.id))) } : nil,
            menu: button.menu.map { items in
                UIMenu(children: items.map { item in
                    item.action { [weak self] in self?.deliver(.screenButtonPress(ButtonPressPayload(id: button.id, menuItemId: item.id))) }
                })
            }
        )
        // `primaryAction` replaces title and image with its own empty ones.
        item.title = button.title
        item.image = image
        item.isEnabled = button.disabled != true
        item.accessibilityLabel = button.accessibilityLabel ?? button.title
        item.accessibilityIdentifier = button.id
        switch button.style {
        case .prominent:
            if #available(iOS 26, *) { item.style = .prominent } else { item.style = .done }
        case .destructive: item.tintColor = .systemRed
        case .plain, nil: break
        }
        return item
    }

    /// Without a colour in the options, the area behind the bars continues the page.
    private func applyBackground() {
        let light = options.backgroundColor.flatMap(UIColor.init(hex:))
        let dark = options.backgroundColorDark.flatMap(UIColor.init(hex:))
        let page = pageBackgrounds
        view.backgroundColor = UIColor { traits in
            (traits.userInterfaceStyle == .dark ? dark ?? light : light ?? dark) ?? page[traits.userInterfaceStyle] ?? .systemBackground
        }
    }

    private func applyScrollOptions() {
        guard let scrollView = webView?.webView.scrollView else { return }
        let options = options
        if let bounces = options.bounces { scrollView.bounces = bounces }
        if options.pullToRefresh == true {
            scrollView.alwaysBounceVertical = true
            guard scrollView.refreshControl == nil else { return }
            let control = UIRefreshControl()
            control.addAction(UIAction { [weak self, weak control] _ in
                Task {
                    try? await self?.webView?.calls.refresh()
                    control?.endRefreshing()
                }
            }, for: .valueChanged)
            scrollView.refreshControl = control
        } else {
            scrollView.refreshControl = nil
        }
    }

    // MARK: Spinner and errors

    /// Short waits show nothing, so a fast screen never flashes a spinner.
    private func updateSpinner() {
        spinnerTask?.cancel()
        guard phase == .loading, snapshotView.image == nil else { return spinner.stopAnimating() }
        spinnerTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled, let self, self.phase == .loading else { return }
            self.spinner.startAnimating()
        }
    }

    private func fail(_ reason: String, _ message: String, _ thrown: RuntimeErrorPayload? = nil) {
        var fields = ["reason": reason, "message": message]
        if let thrown {
            fields["error"] = thrown.name ?? "Error"
            fields["stack"] = thrown.stack ?? ""
        }
        shell.metrics.mark("screen.failed", fields, screen: handle)
        detach()
        finish(phase: .failed)
        loadViewIfNeeded()
        hideError()
        var content = UIContentUnavailableConfiguration.empty()
        content.image = UIImage(systemName: "wifi.exclamationmark")
        content.text = shell.strings.errorTitle
        content.secondaryText = shell.configuration.devServer == nil ? shell.strings.errorMessage : message
        content.button = .borderless()
        content.button.title = shell.strings.retry
        content.buttonProperties.primaryAction = UIAction { [weak self] _ in self?.crashes = []; self?.load() }
        let error = UIContentUnavailableView(configuration: content)
        error.frame = view.bounds
        error.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(error)
        errorView = error
        snapshotView.image = nil
    }

    private func hideError() {
        errorView?.removeFromSuperview()
        errorView = nil
    }
}

extension ScreenOptions {
    func merging(_ other: ScreenOptions) -> ScreenOptions {
        (try? ScreenOptions(json: json.merging(other.json) { $1 })) ?? self
    }
}

extension MenuItem {
    @MainActor
    func action(_ handler: @escaping () -> Void) -> UIAction {
        var attributes: UIMenuElement.Attributes = []
        if destructive == true { attributes.insert(.destructive) }
        if disabled == true { attributes.insert(.disabled) }
        return UIAction(
            title: title, image: systemIcon.flatMap { UIImage(systemName: $0) },
            attributes: attributes, state: checked == true ? .on : .off
        ) { _ in handler() }
    }
}

extension UIColor {
    /// `#rrggbb`
    convenience init?(hex: String) {
        guard hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        self.init(red: CGFloat(value >> 16 & 0xff) / 255, green: CGFloat(value >> 8 & 0xff) / 255, blue: CGFloat(value & 0xff) / 255, alpha: 1)
    }
}
