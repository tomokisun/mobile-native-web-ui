import os
import SafariServices
import UIKit

/// Owns the native stacks, the WebViews behind them and the bridge modules.
@MainActor
public final class Shell {
    /// Compared with `minShellVersion` in the manifest.
    public nonisolated static let version = "0.1.0"

    public let configuration: ShellConfiguration
    public let store = SharedStore()
    /// Install this as the window's root view controller.
    public let rootViewController: UIViewController

    /// The language of the app. Nil when the bundle does not declare its languages.
    public private(set) var language: ShellLanguage?

    /// With its titles in `language`.
    private(set) var manifest: Manifest
    private var bundleManifest: Manifest
    let metrics: Metrics
    let environment: WebEnvironment
    let pool: SparePool
    let offline: Offline
    let connectivity = Connectivity()
    private(set) var modules: NativeModuleSet!
    private var extensions: ExtensionSet!
    /// Counts logins and logouts.
    private(set) var sessions = 0
    private(set) var routes: RouteTable
    private weak var window: UIWindow?
    private let tabController: UITabBarController?
    private var stacks: [StackController] = []
    private var savedModals: [[SavedStacks.Screen]] = []
    private var screens: [String: ScreenHandle] = [:]
    /// Drawn for the link under the finger, and not opened yet.
    private var prepared: WebScreenController?
    private var preparedExpiry: Task<Void, Never>?
    private var rewarm: Task<Void, Never>?
    /// The tab that is being drawn before it is shown.
    private var nextTab: Int?
    private lazy var tabDelegate = TabDelegate(shell: self)
    private weak var focused: WebScreenController?
    private let launchedAt = Metrics.now()
    private let updater: BundleUpdater?
    #if DEBUG
    private var devConnection: DevConnection?
    #endif
    private var lastUpdateCheck: ContinuousClock.Instant?

    /// - Parameter activity: The scene's `stateRestorationActivity`, to come back to the same screens.
    public init(configuration: ShellConfiguration, restoring activity: NSUserActivity? = nil) {
        var configuration = configuration
        #if !DEBUG
        // Whatever answers at that address could use the whole bridge.
        if configuration.devServer != nil {
            Logger(subsystem: "dev.mnwui", category: "shell").error("ShellConfiguration.devServer is ignored in release builds")
            configuration.devServer = nil
        }
        #endif
        self.configuration = configuration
        metrics = Metrics(handler: configuration.onMetric)
        let (updater, webDirectory) = Self.launchBundle(configuration)
        self.updater = updater
        bundleManifest = configuration.manifest ?? Self.readManifest(webDirectory)
        language = Languages.current(of: bundleManifest)
        manifest = bundleManifest.translated(to: language?.locale)
        if let telemetry = configuration.telemetry, configuration.devServer == nil {
            metrics.telemetry = Telemetry(configuration: telemetry, bundleVersion: manifest.bundleVersion)
        }
        if updater?.takeReverted() == true { metrics.mark("update.reverted") }
        routes = RouteTable(routes: manifest.routes)
        offline = Offline.open(user: configuration.session?.userID, bundleVersion: Self.dataVersion(manifest, language))
        environment = WebEnvironment(webDirectory: webDirectory, devServer: configuration.devServer, language: language, metrics: metrics)
        pool = SparePool(environment: environment, capacity: configuration.spareCount)

        let tabs = manifest.tabs
        let controller = tabs.isEmpty ? nil : UITabBarController()
        tabController = controller
        let container = controller ?? UIViewController()
        rootViewController = container

        let ui = ShellUI(shell: self)
        environment.showDialog = { await ui.show($0) }
        offline.attach(self)
        connectivity.onChange = { [weak self] in self?.networkChanged(online: $0) }
        modules = NativeModuleSet(shell: self)
        configuration.configureModules?(&modules)
        extensions = ExtensionSet(configuration.extensions?(self) ?? [])
        environment.capabilities.merge(extensions.capabilities) { $1 }
        environment.openExternal = { [weak self] url in Task { try? await self?.openExternal(url) } }
        store.broadcast = { [weak self] event, origin in self?.broadcast(event, except: origin) }

        let roots = tabs.isEmpty ? ["/"] : tabs.map(\.url)
        let saved = SavedStacks(activity: activity).flatMap { $0.stacks.count == roots.count ? $0 : nil }
        savedModals = saved?.modals ?? []
        stacks = roots.enumerated().map { index, url in
            let screens = saved?.stacks[index].map(restore) ?? []
            return StackController(screens: screens.isEmpty ? [makeScreen(url: url, presentation: .tabRoot, openerID: nil)] : screens, shell: self)
        }
        if let controller {
            for (stack, tab) in zip(stacks, tabs) {
                // SwiftUI tabs draw the filled symbol. An app that names a selected one wants the two to differ.
                let filled = tab.selectedSystemIcon == nil ? tab.systemIcon.flatMap { UIImage(systemName: "\($0).fill") } : nil
                stack.tabBarItem = UITabBarItem(
                    title: tab.title, image: filled ?? tab.systemIcon.flatMap { UIImage(systemName: $0) },
                    selectedImage: tab.selectedSystemIcon.flatMap { UIImage(systemName: $0) }
                )
                stack.tabBarItem.accessibilityIdentifier = tab.id
            }
            controller.viewControllers = stacks
            controller.delegate = tabDelegate
            if let saved, tabs.indices.contains(saved.tab) { controller.selectedIndex = saved.tab }
        } else {
            container.addChild(stacks[0])
            stacks[0].view.frame = container.view.bounds
            stacks[0].view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            container.view.addSubview(stacks[0].view)
            stacks[0].didMove(toParent: container)
        }
        applyDirection()
        observeApp()
        #if DEBUG
        if let server = configuration.devServer { devConnection = DevConnection(server: server, shell: self) }
        #endif
    }

    private var themeTint: UIColor? {
        guard configuration.followsWebTheme, let theme = manifest.theme?.ios,
              let light = UIColor(hex: theme.light.accent), let dark = UIColor(hex: theme.dark.accent) else { return nil }
        return UIColor { $0.userInterfaceStyle == .dark ? dark : light }
    }

    /// Warms the first WebView and draws the first screen.
    public func start(in window: UIWindow) {
        if let tint = configuration.tintColor ?? themeTint { window.tintColor = tint }
        self.window = window
        applyDirection()
        pool.start(in: window)
        applyLiveWindow()
        // The window is on screen by then, which UIKit needs to present anything.
        Task { restoreModals() }
        PushNotifications.shared.attach(self)
        guard let first = currentStack.topViewController as? WebScreenController else { return }
        first.onFallback = { [updater] in updater?.setWaiting(true) }
        Task {
            _ = await first.waitUntilSettled(timeout: .seconds(60))
            first.onFallback = nil
            metrics.mark("launch.firstReady", ["ms": Metrics.now() - launchedAt, "ok": first.phase == .ready], screen: first.handle)
            if first.phase == .ready || first.didLoaderFail {
                updater?.confirm()
            } else if first.phase == .failed {
                updater?.setWaiting(false)
            }
            checkForUpdatesIfDue()
        }
    }

    // MARK: State restoration

    /// Return this from the scene delegate's `stateRestorationActivity(for:)`.
    public var stateRestorationActivity: NSUserActivity {
        SavedStacks(tab: tabController?.selectedIndex ?? 0, stacks: stacks.map(save), modals: modalStacks.filter { !$0.isBeingDismissed }.map(save)).activity
    }

    /// iOS asks for the screens once, about a second after the app has left. A page that is busy by then tells its last
    /// input later, so iOS has to ask again.
    func stateChanged() {
        guard let scene = window?.windowScene, scene.activationState == .background else { return }
        UIApplication.shared.requestSceneSessionRefresh(scene.session)
        // It asks a moment later.
        finishInBackground("dev.mnwui.save") { try? await Task.sleep(for: .seconds(1)) }
    }

    /// Gives busy pages the time to tell their last input.
    private func waitForStates() {
        let pages = screens.values.compactMap { $0.viewController as? WebScreenController }.filter { $0.phase == .ready }.compactMap(\.webView)
        finishInBackground("dev.mnwui.state") {
            // What a page has to tell comes before its answer.
            for page in pages { _ = try? await page.calls.captureState() }
        }
    }

    private func save(_ stack: StackController) -> [SavedStacks.Screen] {
        stack.viewControllers.compactMap { controller in
            controller.screenHandle.map {
                SavedStacks.Screen(id: $0.id, url: $0.url, presentation: $0.presentation, openerID: $0.openerID, state: (controller as? WebScreenController)?.state)
            }
        }
    }

    /// Each modal is presented from the one below, once that one is there.
    private func restoreModals() {
        guard !savedModals.isEmpty else { return }
        let saved = savedModals.removeFirst()
        present(saved.map(restore), as: saved[0].presentation, animated: false) { [weak self] in self?.restoreModals() }
    }

    private func restore(_ saved: SavedStacks.Screen) -> UIViewController {
        makeScreen(url: saved.url, presentation: saved.presentation, openerID: saved.openerID, id: saved.id, state: saved.state)
    }

    // MARK: Updates

    /// Downloads a newer web bundle now. It runs from the next cold start.
    @discardableResult
    public func checkForUpdates() async throws -> UpdateResult {
        guard let updater else { return .upToDate }
        lastUpdateCheck = .now
        do {
            let result = try await updater.check()
            metrics.mark("update", ["result": result.rawValue])
            return result
        } catch {
            metrics.mark("update", ["error": "\(error)", "reason": UpdateError.reason(for: error)])
            throw error
        }
    }

    private func checkForUpdatesIfDue() {
        guard let updates = configuration.updates, lastUpdateCheck.map({ $0.duration(to: .now) >= updates.checkInterval }) ?? true else { return }
        Task { try? await checkForUpdates() }
    }

    private static var launchedBundles: [URL: (BundleUpdater, URL)] = [:]

    /// The bundle is picked once per process, so a second shell never runs another version.
    private static func launchBundle(_ configuration: ShellConfiguration) -> (BundleUpdater?, URL) {
        let embedded = configuration.webDirectory
        guard let updates = configuration.updates, configuration.devServer == nil else { return (nil, embedded) }
        if let launched = launchedBundles[updates.url] { return launched }
        let session = URLSession(configuration: .ephemeral)
        let base = updates.url.deletingLastPathComponent()
        do {
            let updater = try BundleUpdater(
                directory: .applicationSupportDirectory.appending(path: "mnwui", directoryHint: .isDirectory),
                publicKey: updates.publicKey, shellVersion: version, embedded: embedded,
                embeddedBuiltAt: readManifest(embedded).builtAt ?? 0
            ) { path in
                let url = path == BundleUpdater.feed ? updates.url : base.appending(path: path)
                let (data, response) = try await session.data(from: url)
                if let status = (response as? HTTPURLResponse)?.statusCode, status != 200 { throw UpdateError.http(status) }
                return data
            }
            let launched = (updater, updater.launch() ?? embedded)
            launchedBundles[updates.url] = launched
            return launched
        } catch {
            fatalError("MNWUI: updates.publicKey is not a key from `mnwui-release keygen`: \(error)")
        }
    }

    // MARK: Language

    /// The shell's own words in the language of the app.
    public var strings: ShellStrings { configuration.strings(language?.locale ?? Locale.preferredLanguages.first ?? "en") }

    var semanticContentAttribute: UISemanticContentAttribute {
        switch language?.direction {
        case .rtl: .forceRightToLeft
        case .ltr: .forceLeftToRight
        case nil: .unspecified
        }
    }

    /// Keeps the language for the next launches and draws every screen again in it. `tag` is one of
    /// the bundle's `locales`, or nil to follow the device.
    public func setLocale(_ tag: String?) throws {
        guard tag != language?.chosen else { return }
        try Languages.choose(tag, of: bundleManifest)
        language = Languages.current(of: bundleManifest)
        manifest = bundleManifest.translated(to: language?.locale)
        routes = RouteTable(routes: manifest.routes)
        environment.language = language
        store.clearQueries()
        _ = Offline.open(user: configuration.session?.userID, bundleVersion: Self.dataVersion(manifest, language))
        applyDirection()
        for (stack, tab) in zip(stacks, manifest.tabs) { stack.tabBarItem.title = tab.title }
        pool.languageChanged()
        for screen in allStacks.flatMap(\.screens) {
            screen.languageChanged(options: routes.match(screen.handle.url)?.route.options ?? ScreenOptions())
        }
    }

    /// The server may have answered in the last language, so saved data goes with it as it does with a bundle.
    private static func dataVersion(_ manifest: Manifest, _ language: ShellLanguage?) -> String {
        [manifest.bundleVersion, language?.locale].compactMap { $0 }.joined(separator: " ")
    }

    /// The dev server has other screens or titles now.
    func routesChanged(in manifest: Manifest) {
        bundleManifest.routes = manifest.routes
        bundleManifest.locales = manifest.locales
        self.manifest = bundleManifest.translated(to: language?.locale)
        routes = RouteTable(routes: self.manifest.routes)
    }

    private func applyDirection() {
        // Alerts, sheets and native screens take it from the window, the bars and stacks from their views.
        if let language {
            window?.traitOverrides.layoutDirection = language.direction == .rtl ? .rightToLeft : .leftToRight
        } else {
            window?.traitOverrides.remove(UITraitLayoutDirection.self)
        }
        tabController?.viewIfLoaded?.semanticContentAttribute = semanticContentAttribute
        tabController?.tabBar.semanticContentAttribute = semanticContentAttribute
        allStacks.forEach { $0.applyDirection() }
    }

    // MARK: Public navigation

    /// Opens a URL the way the route manifest says. Use it for deep links and notifications.
    public func open(_ url: URL) {
        let path = Self.route(from: url)
        Task {
            _ = try? await open(OpenParams(url: path), from: nil, forcePresent: false)
            visibleScreen?.deliver(.appDeepLink(DeepLinkPayload(url: url.absoluteString)))
        }
    }

    /// Opens the screen a tapped notification points to and tells it about the tap.
    func open(_ notification: NotificationPayload) {
        Task {
            if let url = notification.url.flatMap({ URL(string: $0) }) {
                // A screen on its way in would make the shell ignore this one.
                while topStack.isOpening { try? await Task.sleep(for: .milliseconds(16)) }
                _ = try? await open(OpenParams(url: Self.route(from: url)), from: nil, forcePresent: false)
            }
            visibleScreen?.deliver(.notificationsOpened(notification))
        }
    }

    /// Opens a URL from a native screen.
    @discardableResult
    public func open(_ url: String, from screen: ScreenHandle?) async throws -> OpenResult {
        try await open(OpenParams(url: url), from: screen, forcePresent: false)
    }

    /// Closes a native screen, delivering `result` to the screen that opened it.
    public func close(_ screen: ScreenHandle, result: Any? = nil) {
        if let result { screen.result = result }
        // Only the top screen can close, so closing twice never takes the screen below with it.
        guard let controller = screen.viewController, let stack = controller.navigationController as? StackController,
              stack.topViewController === controller else { return }
        if stack.viewControllers.first === controller { dismiss(stack) } else { stack.popViewController(animated: true) }
    }

    /// Tell the shell about a login or logout that happened outside the bridge. Either way the next user must not see
    /// data of the last one.
    public func sessionChanged(loggedIn: Bool) {
        sessions += 1
        (modules.session as? ShellSession)?.forgetRefresh()
        store.clearQueries()
        offline.sessionChanged(user: loggedIn ? configuration.session?.userID : nil)
        broadcast(.sessionChanged(SessionResult(loggedIn: loggedIn)), except: nil)
    }

    public var status: ShellStatus {
        let visible = topStack.topViewController
        let entries = allStacks.flatMap(\.viewControllers).compactMap { controller -> ShellStatus.Screen? in
            guard let handle = controller.screenHandle else { return nil }
            let phase = (controller as? WebScreenController).map { ShellStatus.ScreenPhase(rawValue: "\($0.phase)")! } ?? .native
            return .init(id: handle.id, url: handle.url, presentation: handle.presentation, phase: phase, isVisible: controller === visible)
        }
        return ShellStatus(
            screens: entries,
            liveWebViews: allStacks.flatMap(\.screens).count { $0.webView != nil },
            spareWebViews: pool.count,
            warmSpareWebViews: pool.warmCount,
            hibernatedScreens: entries.count { $0.phase == .hibernated },
            bundleVersion: manifest.bundleVersion
        )
    }

    // MARK: For the app's own modules

    /// Sends one of the app's events to a screen, or to every screen that has a WebView.
    public func send(_ event: NativeEvent, to screen: ScreenHandle? = nil) {
        guard let screen else { return broadcast(event, except: nil) }
        (screens[screen.id]?.viewController as? WebScreenController)?.deliver(event)
    }

    /// Presents a controller of the app over whatever is on screen, once nothing else comes or goes.
    public func present(_ controller: UIViewController) async {
        await presentationsSettle()
        let presenter = topViewController
        if let popover = controller.popoverPresentationController, popover.sourceView == nil, popover.barButtonItem == nil {
            popover.sourceView = presenter.view
            popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
        }
        presenter.present(controller, animated: true)
    }

    /// Presents a controller and waits until its delegate answers. A controller that goes away without
    /// an answer, for example because a deep link closed it, gives `otherwise`.
    /// - Parameter make: Returns the controller and its delegate, which is kept for as long as the controller.
    public func present<Value>(otherwise: Value, _ make: @escaping (Answer<Value>) -> (UIViewController, AnyObject?)) async -> Value {
        await presentationsSettle()
        return await withCheckedContinuation { continuation in
            let (controller, delegate) = make(Answer(continuation, otherwise: otherwise))
            if let delegate { controller.hold(delegate) }
            Task { await present(controller) }
        }
    }

    /// Stores data and returns the URL the web can load it from until the app restarts.
    public func publishFile(_ data: Data, extension ext: String) throws -> String {
        try environment.assets.publish(data, extension: ext)
    }

    /// Copies a file and returns the URL the web can load it from until the app restarts.
    public func publishFile(copying file: URL) throws -> String {
        try environment.assets.publish(copying: file)
    }

    /// The file behind a URL from `publishFile` or `pickImage`.
    public func publishedFile(_ url: String) -> URL? {
        environment.assets.publishedFile(url)
    }

    func dispatch(_ method: String, _ params: [String: Any], from screen: ScreenHandle) async throws -> [String: Any]? {
        guard let target = extensions.find(method) else { return try await modules.dispatch(method, params, from: screen) }
        return try await target.module.dispatch(target.method, params, from: screen)
    }

    /// What changes data still counts when it arrives after its screen has closed. What acts on a screen does not.
    func outlivesScreen(_ method: String) -> Bool {
        extensions.find(method) != nil || method.hasPrefix("store.") || method.hasPrefix("storage.")
            || ["outbox.add", "navigation.setTabBadge", "notifications.setBadge", "notifications.clear"].contains(method)
    }

    // MARK: Opening

    func open(_ params: OpenParams, from opener: ScreenHandle?, forcePresent: Bool) async throws -> OpenResult {
        let received = Metrics.now()
        if Self.isAbsolute(params.url) {
            guard let url = URL(string: params.url) else { throw BridgeError(code: "bad_params", message: "not a URL: \(params.url)") }
            try await openExternal(url)
            return OpenResult()
        }
        let presentation = presentation(of: params, forcePresent: forcePresent)

        if presentation == .external {
            guard let url = URL(string: Self.rooted(params.url), relativeTo: configuration.externalBaseURL), url.scheme != nil else {
                throw BridgeError(code: "bad_params", message: "externalBaseURL is needed to open \(params.url)")
            }
            try await openExternal(url)
            return OpenResult()
        }
        if presentation == .tabRoot, let index = manifest.tabs.firstIndex(where: { RouteTable.path(of: $0.url) == RouteTable.path(of: params.url) }) {
            await selectTab(index)
            return OpenResult()
        }

        let openerStack = opener?.viewController?.navigationController as? StackController
        let stack = openerStack ?? topStack
        if stack.isReplacing {
            while stack.isReplacing { try await Task.sleep(for: .milliseconds(16)) }
            // The new screen has the id of the one that asked. Neither is left when the user went back.
            let current = opener.flatMap { screens[$0.id] }
            guard opener == nil || current != nil else { return OpenResult() }
            return try await open(params, from: current, forcePresent: forcePresent)
        }
        guard !stack.isOpening else { return OpenResult() }
        // The second tap of two fast ones: the first screen is already sliding in.
        if let opener, opener.viewController !== topStack.topViewController,
           stack.transitionCoordinator != nil || params.tappedAt ?? received < stack.openedAt { return OpenResult() }
        stack.isOpening = true
        defer { stack.isOpening = false }

        let covered = topStack.topViewController as? WebScreenController
        let ahead = takePrepared(url: params.url, presentation: presentation, openerID: opener?.id)
        let controller = ahead ?? makeScreen(url: params.url, presentation: presentation, openerID: opener?.id)
        let screen = controller as? WebScreenController
        let hit = ahead != nil || pool.warmCount > 0
        screen?.load()
        covered?.prepareToBeCovered()
        let inTime = await screen?.waitUntilSettled(timeout: configuration.readyTimeout) ?? true
        // The user may have left the opener while its next screen was being drawn.
        if let opener, let openerStack, openerStack.isBeingDismissed || screens[opener.id] == nil || opener.viewController?.navigationController == nil {
            didClose([controller])
            return OpenResult()
        }

        if presentation == .modal || presentation == .sheet { await presentationsSettle() }

        let startedAt = Metrics.now()
        switch presentation {
        case .modal, .sheet: present([controller], as: presentation)
        // Without an opener the screen goes where the user is by now, which may no longer be the modal it started from.
        default: (openerStack ?? topStack).pushViewController(controller, animated: true)
        }
        stack.openedAt = startedAt
        metrics.mark("push", [
            "presentation": presentation.rawValue, "via": inTime ? "ready" : "timeout", "spareHit": hit, "ahead": ahead != nil,
            "tapToPush": params.tappedAt.map { startedAt - $0 } ?? -1, "nativeToPush": startedAt - received,
        ], screen: controller.screenHandle)
        return OpenResult(screenId: controller.screenHandle?.id)
    }

    private func presentation(of params: OpenParams, forcePresent: Bool) -> Presentation {
        // A URL without a route opens too, and shows the error screen the user can go back from.
        let presentation = params.presentation ?? routes.match(params.url)?.route.presentation ?? .push
        return forcePresent && (presentation == .push || presentation == .tabRoot) ? .modal : presentation
    }

    /// A finger is on a link. Draws the screen behind it, so that it can slide in as soon as the finger is up.
    func prepare(_ params: OpenParams, from opener: ScreenHandle) {
        let presentation = presentation(of: params, forcePresent: false)
        guard let route = routes.match(params.url)?.route, route.preload == true, route.native == nil,
              presentation != .external, presentation != .tabRoot, pool.warmCount > 0,
              let stack = opener.viewController?.navigationController as? StackController,
              !stack.isOpening, stack.transitionCoordinator == nil, stack.topViewController === opener.viewController else { return }
        dropPrepared()
        prepared = makeScreen(url: params.url, presentation: presentation, openerID: opener.id) as? WebScreenController
        prepared?.load()
        preparedExpiry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(1))
            if !Task.isCancelled { self?.dropPrepared() }
        }
    }

    private func takePrepared(url: String, presentation: Presentation, openerID: String?) -> WebScreenController? {
        guard let screen = prepared else { return nil }
        guard screen.handle.url == url, screen.handle.presentation == presentation, screen.handle.openerID == openerID, screen.phase != .failed else {
            dropPrepared()
            return nil
        }
        preparedExpiry?.cancel()
        prepared = nil
        return screen
    }

    private func dropPrepared() {
        preparedExpiry?.cancel()
        guard let screen = prepared else { return }
        prepared = nil
        screens[screen.handle.id] = nil
        screen.close()
    }

    private func makeScreen(url: String, presentation: Presentation, openerID: String?, id: String = UUID().uuidString, state: ScreenState? = nil) -> UIViewController {
        let match = routes.match(url)
        let handle = ScreenHandle(id: id, url: url, route: match?.route.pattern ?? "unmatched", presentation: presentation, openerID: openerID)
        screens[id] = handle
        if let name = match?.route.native, let make = configuration.nativeScreens[name] {
            let controller = make(NativeScreenContext(screen: handle, params: match?.params ?? [:], shell: self))
            controller.screenHandle = handle
            return controller
        }
        return WebScreenController(handle: handle, options: match?.route.options ?? ScreenOptions(), shell: self, restored: state)
    }

    private func present(_ controllers: [UIViewController], as presentation: Presentation, animated: Bool = true, completion: @escaping () -> Void = {}) {
        let stack = StackController(screens: controllers, shell: self)
        stack.modalPresentationStyle = .pageSheet
        let controller = controllers[0]
        if controller.navigationItem.leftBarButtonItems?.isEmpty != false {
            controller.navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self, weak stack] _ in
                guard let self, let stack else { return }
                Task {
                    if await (stack.viewControllers.first as? WebScreenController)?.confirmBack() ?? true { self.dismiss(stack) }
                }
            })
            // The system's own label follows the languages of the app's Info.plist.
            if let language { controller.navigationItem.leftBarButtonItem?.accessibilityLabel = configuration.strings(language.locale).close }
        }
        stack.presentationController?.delegate = stack
        if presentation == .sheet { stack.applyDetents() }
        // UIKit does not tell the covered screen, because the sheet leaves part of it in view.
        if let focused { blur(focused) }
        topViewController.present(stack, animated: animated) { [weak self] in
            self?.applyLiveWindow()
            completion()
        }
    }

    /// UIKit drops a presentation that starts while another one still comes or goes.
    func presentationsSettle() async {
        let deadline = ContinuousClock.now + .seconds(2)
        while sequence(first: rootViewController, next: \.presentedViewController).contains(where: { $0.isBeingPresented || $0.isBeingDismissed }),
              ContinuousClock.now < deadline {
            try? await Task.sleep(for: .milliseconds(16))
        }
    }

    /// A page may navigate as soon as it is drawn, before its own push has started. Its calls go on in the order they came.
    func waitUntilPlaced(_ screen: ScreenHandle) async {
        if screen.isPlacing { await withCheckedContinuation { screen.placing.append($0) } }
        screen.isPlacing = true
        await placed(screen)
        // The next call can only run once this one waits again, and by then the shell knows what it does.
        // Tasks that await each other are woken in any order.
        if screen.placing.isEmpty { screen.isPlacing = false } else { screen.placing.removeFirst().resume() }
    }

    private func placed(_ screen: ScreenHandle) async {
        guard screens[screen.id] === screen, screen.viewController?.navigationController == nil else { return }
        while screens[screen.id] === screen, screen.viewController?.navigationController == nil {
            try? await Task.sleep(for: .milliseconds(16))
        }
        await (screen.viewController?.navigationController as? StackController)?.transitionEnds()
        await presentationsSettle()
    }

    // MARK: Closing

    func pop(_ screen: ScreenHandle, result: Any?) {
        close(screen, result: result)
    }

    func popToRoot(_ screen: ScreenHandle) {
        (screen.viewController?.navigationController as? StackController)?.popToRootViewController(animated: true)
    }

    /// Closes the modal the screen is in. The result goes to whoever opened the modal.
    func dismissModal(of screen: ScreenHandle, result: Any?) {
        guard let stack = screen.viewController?.navigationController as? StackController, !stacks.contains(stack) else {
            return pop(screen, result: result)
        }
        if let result { stack.viewControllers.first?.screenHandle?.result = result }
        dismiss(stack)
    }

    func dismiss(_ stack: StackController) {
        guard !stacks.contains(stack), !stack.isBeingDismissed, let presenter = stack.presentingViewController else { return }
        // Modals opened on top of this one go away with it.
        let closing = modalStacks.drop { $0 !== stack }
        presenter.dismiss(animated: true) { [weak self] in closing.reversed().forEach { self?.didDismiss($0) } }
    }

    func didDismiss(_ stack: StackController) {
        didClose(stack.viewControllers)
        applyLiveWindow()
        focusVisibleScreen()
    }

    func didClose(_ controllers: [UIViewController]) {
        let handles = controllers.compactMap(\.screenHandle).filter { screens.removeValue(forKey: $0.id) != nil }
        controllers.forEach { ($0 as? WebScreenController)?.close() }
        for handle in handles {
            guard let opener = handle.openerID.flatMap({ screens[$0] })?.viewController as? WebScreenController else { continue }
            opener.deliver(.navigationResult(NavigationResultPayload(screenId: handle.id, url: handle.url, result: handle.result)))
        }
    }

    func replace(_ screen: ScreenHandle, url: String) async throws -> OpenResult {
        guard let stack = screen.viewController?.navigationController as? StackController, stack.topViewController === screen.viewController else {
            throw BridgeError(code: "not_visible", message: "only the top screen can be replaced")
        }
        guard !stack.isOpening else { return OpenResult() }
        stack.isOpening = true
        stack.isReplacing = true
        defer {
            stack.isOpening = false
            stack.isReplacing = false
        }
        // Keeping the id means the opener still gets the result of whatever ends up closing.
        let next = makeScreen(url: url, presentation: screen.presentation, openerID: screen.openerID, id: screen.id)
        screens[screen.id] = screen
        if let web = next as? WebScreenController {
            web.load()
            _ = await web.waitUntilSettled(timeout: configuration.readyTimeout)
        }
        await stack.transitionEnds()
        // The user may have left while the next screen was being drawn.
        guard stack.topViewController === screen.viewController, screens[screen.id] === screen, !stack.isBeingDismissed else {
            (next as? WebScreenController)?.close()
            return OpenResult()
        }
        screens[screen.id] = next.screenHandle
        stack.replaceTop(with: next)
        return OpenResult(screenId: screen.id)
    }

    // MARK: Tabs

    func selectTab(id: String) async throws {
        guard let index = manifest.tabs.firstIndex(where: { $0.id == id }) else {
            throw BridgeError(code: "bad_params", message: "no tab \(id)")
        }
        await selectTab(index)
    }

    /// Shows a short text on a tab, such as an unread count. Nil removes it.
    public func setTabBadge(_ text: String?, onTab id: String) throws {
        guard let index = manifest.tabs.firstIndex(where: { $0.id == id }) else {
            throw BridgeError(code: "bad_params", message: "no tab \(id)")
        }
        stacks[index].tabBarItem.badgeValue = text
    }

    /// Returns once the tab is on screen.
    private func selectTab(_ index: Int) async {
        await presentationsSettle()
        if rootViewController.presentedViewController != nil {
            let modals = modalStacks
            await withCheckedContinuation { continuation in rootViewController.dismiss(animated: true) { continuation.resume() } }
            modals.forEach { didClose($0.viewControllers) }
        }
        nextTab = index
        // The current tab stays until the next one is drawn, for as long as a push would wait.
        if let screen = undrawnScreen(in: stacks[index]) {
            screen.setWantsLive(true)
            _ = await screen.waitUntilSettled(timeout: configuration.readyTimeout)
        }
        guard nextTab == index else { return }
        nextTab = nil
        tabController?.selectedIndex = index
        applyLiveWindow()
    }

    private func undrawnScreen(in stack: StackController) -> WebScreenController? {
        guard let screen = stack.topViewController as? WebScreenController, screen.phase != .ready, screen.phase != .failed else { return nil }
        return screen
    }

    // MARK: Live window

    private var currentStack: StackController {
        (tabController?.selectedViewController as? StackController) ?? stacks[0]
    }

    private var modalStacks: [StackController] {
        sequence(first: rootViewController) { $0.presentedViewController }.compactMap { $0 as? StackController }
    }

    private var allStacks: [StackController] { stacks + modalStacks }
    private var topStack: StackController { modalStacks.last { !$0.isBeingDismissed } ?? currentStack }
    var visibleScreen: WebScreenController? { topStack.topViewController as? WebScreenController }

    /// The controller that alerts and sheets are presented from.
    var topViewController: UIViewController {
        var top = rootViewController
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        return top
    }

    /// Screens near the top of the current stacks keep a WebView; the rest hibernate. Other
    /// tabs keep their top screen if it is alive, but are not drawn until selected.
    func applyLiveWindow() {
        for stack in allStacks {
            let active = stack === currentStack || !stacks.contains(stack)
            for (depth, controller) in stack.viewControllers.reversed().enumerated() {
                guard let screen = controller as? WebScreenController else { continue }
                if active { screen.setWantsLive(depth < configuration.liveWindow) } else if depth > 0 { screen.setWantsLive(false) }
            }
        }
        metrics.mark("stack", [
            "depth": topStack.viewControllers.count, "live": allStacks.flatMap(\.screens).count { $0.webView != nil }, "spares": pool.warmCount,
        ])
    }

    func handleMemoryWarning() {
        metrics.mark("app.memoryWarning")
        broadcast(.appMemoryWarning, except: nil)
        pool.drain()
        let visible = visibleScreen
        for screen in allStacks.flatMap(\.screens) where screen !== visible { screen.setWantsLive(false) }
        rewarm?.cancel()
        rewarm = Task { [weak self] in
            try? await Task.sleep(for: .seconds(10))
            if !Task.isCancelled { self?.pool.replenish() }
        }
    }

    // MARK: Focus

    func focusVisibleScreen() {
        guard let screen = visibleScreen, screen !== focused, screen.viewIfLoaded?.window != nil else { return }
        if let focused { blur(focused) }
        focused = screen
        screen.deliver(.screenFocus)
    }

    func blur(_ screen: WebScreenController) {
        guard screen === focused else { return }
        focused = nil
        screen.deliver(.screenBlur)
    }

    // MARK: Events

    func broadcast(_ event: NativeEvent, except origin: ScreenHandle?) {
        // Screens that are being opened are not on a stack yet.
        for screen in screens.values.compactMap({ $0.viewController as? WebScreenController }) where screen.webView != nil && screen.handle !== origin {
            screen.deliver(event)
        }
    }

    private func networkChanged(online: Bool) {
        broadcast(.appNetwork(NetworkPayload(online: online)), except: nil)
        if online { allStacks.flatMap(\.screens).forEach { $0.reconnected() } }
    }

    private func observeApp() {
        let states: [(Notification.Name, AppState)] = [
            (UIApplication.didBecomeActiveNotification, .active),
            (UIApplication.willResignActiveNotification, .inactive),
            (UIApplication.didEnterBackgroundNotification, .background),
        ]
        for (name, state) in states {
            observe(name) { $0.broadcast(.appState(AppStatePayload(state: state)), except: nil) }
        }
        // The first check waits for the first screen.
        observe(UIApplication.didBecomeActiveNotification) { if $0.lastUpdateCheck != nil { $0.checkForUpdatesIfDue() } }
        // The process can end at any time from then on.
        observe(UIApplication.didEnterBackgroundNotification) {
            $0.metrics.telemetry?.flushInBackground()
            $0.waitForStates()
        }
        observe(UIApplication.didReceiveMemoryWarningNotification) { $0.handleMemoryWarning() }
    }

    private func observe(_ name: Notification.Name, _ body: @escaping @MainActor (Shell) -> Void) {
        // The shell lives as long as the app, so the observer is never removed.
        NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { if let self { body(self) } }
        }
    }

    // MARK: Helpers

    func openExternal(_ url: URL) async throws {
        if url.scheme == "https" || url.scheme == "http" {
            await presentationsSettle()
            topViewController.present(SFSafariViewController(url: url), animated: true)
        } else if await !UIApplication.shared.open(url) {
            throw BridgeError(code: "unavailable", message: "no app opens \(url)")
        }
    }

    private static func isAbsolute(_ url: String) -> Bool {
        url.range(of: "^[a-zA-Z][a-zA-Z0-9+.-]*:", options: .regularExpression) != nil
    }

    /// Starts with exactly one slash. With two, URL parsers read the first segment as a host.
    private static func rooted(_ path: String) -> String {
        "/" + path.drop { $0 == "/" || $0 == "\\" }
    }

    /// `myapp://items/1` and `https://example.com/items/1` both open `/items/1`.
    static func route(from url: URL) -> String {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: true) else { return "/" }
        let web = url.scheme == "https" || url.scheme == "http"
        let host = web ? "" : parts.percentEncodedHost.map { "/" + $0 } ?? ""
        // `myapp:items` has no path but a name. iOS 17.0 ends the app when `URL.path(percentEncoded:)` is asked about it.
        let path = parts.percentEncodedPath.hasPrefix("/") ? parts.percentEncodedPath : ""
        return rooted(host + path) + (parts.percentEncodedQuery.map { "?" + $0 } ?? "")
    }

    static func readManifest(_ directory: URL) -> Manifest {
        do {
            let data = try Data(contentsOf: directory.appending(path: "mnwui.json"))
            guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                throw BridgeError(code: "bad_manifest", message: "not an object")
            }
            return try Manifest(json: json)
        } catch {
            fatalError("MNWUI: \(directory.path)/mnwui.json could not be read: \(error)")
        }
    }
}

/// On its own, so that apps do not see the calls of UIKit on `Shell`.
private final class TabDelegate: NSObject, UITabBarControllerDelegate {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool {
        shell.shouldSelect(viewController, in: tabBarController)
    }

    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        shell.applyLiveWindow()
    }
}

extension Shell {
    fileprivate func shouldSelect(_ viewController: UIViewController, in tabBarController: UITabBarController) -> Bool {
        // Tapping the current tab at its root scrolls to the top; UIKit already pops deeper stacks.
        if viewController === tabBarController.selectedViewController, let stack = viewController as? StackController,
           stack.viewControllers.count == 1, let scrollView = stack.screens.first?.webView?.webView.scrollView {
            scrollView.setContentOffset(CGPoint(x: 0, y: -scrollView.adjustedContentInset.top), animated: true)
        }
        if let stack = viewController as? StackController, stack !== tabBarController.selectedViewController,
           undrawnScreen(in: stack) != nil, let index = stacks.firstIndex(of: stack) {
            Task { await selectTab(index) }
            return false
        }
        nextTab = nil
        return true
    }
}

#if DEBUG
/// Ways to force conditions that are hard to reach by hand. Debug builds only.
@MainActor
public struct ShellDebug {
    let shell: Shell

    /// Kills the WebContent process of the visible screen, as iOS does under pressure.
    public func killVisibleWebView() {
        let selector = NSSelectorFromString("_killWebContentProcess")
        guard let webView = shell.visibleScreen?.webView?.webView, webView.responds(to: selector) else { return }
        webView.perform(selector)
    }

    public func simulateMemoryWarning() {
        shell.handleMemoryWarning()
    }
}

extension Shell {
    public var debug: ShellDebug { ShellDebug(shell: self) }
}
#endif
