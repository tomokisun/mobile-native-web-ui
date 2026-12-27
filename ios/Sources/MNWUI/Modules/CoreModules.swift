import UIKit

extension NativeModuleSet {
    init(shell: Shell) {
        self.init(
            navigation: ShellNavigation(shell: shell), screen: ShellScreen(), ui: ShellUI(shell: shell), haptics: ShellHaptics(),
            session: ShellSession(shell: shell), store: ShellStore(shell: shell),
            outbox: ShellOutbox(offline: shell.offline), storage: KeychainStorage(),
            device: ShellDevice(shell: shell), app: ShellApp(shell: shell), notifications: ShellNotifications()
        )
    }
}

final class ShellNavigation: NavigationModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func push(_ params: OpenParams, from screen: ScreenHandle) async throws -> OpenResult {
        await shell.waitUntilPlaced(screen)
        return try await shell.open(params, from: screen, forcePresent: false)
    }

    func present(_ params: OpenParams, from screen: ScreenHandle) async throws -> OpenResult {
        await shell.waitUntilPlaced(screen)
        return try await shell.open(params, from: screen, forcePresent: true)
    }

    func prepare(_ params: OpenParams, from screen: ScreenHandle) async {
        shell.prepare(params, from: screen)
    }

    func replace(_ params: ReplaceParams, from screen: ScreenHandle) async throws -> OpenResult {
        await shell.waitUntilPlaced(screen)
        return try await shell.replace(screen, url: params.url)
    }

    func pop(_ params: CloseParams, from screen: ScreenHandle) async {
        await shell.waitUntilPlaced(screen)
        shell.close(screen, result: params.result)
    }

    func popToRoot(from screen: ScreenHandle) async {
        await shell.waitUntilPlaced(screen)
        shell.popToRoot(screen)
    }

    func dismiss(_ params: CloseParams, from screen: ScreenHandle) async {
        await shell.waitUntilPlaced(screen)
        shell.dismissModal(of: screen, result: params.result)
    }

    func setResult(_ params: CloseParams, from screen: ScreenHandle) { screen.result = params.result }
    func setTabBadge(_ params: TabBadgeParams, from screen: ScreenHandle) async throws { try shell.setTabBadge(params.text, onTab: params.id) }
    func switchTab(_ params: SwitchTabParams, from screen: ScreenHandle) async throws { try await shell.selectTab(id: params.id) }

    func setBackGuard(_ params: BackGuardParams, from screen: ScreenHandle) {
        screen.guarded = params.enabled
        (screen.viewController?.navigationController as? StackController)?.applyGuard()
    }
}

final class ShellScreen: ScreenModule {
    func setOptions(_ params: ScreenOptions, from screen: ScreenHandle) {
        (screen.viewController as? WebScreenController)?.setOptions(params)
    }
}

final class ShellSession: SessionModule {
    private unowned let shell: Shell
    private var refreshing: (task: Task<AccessToken, Error>, forced: Bool)?
    init(shell: Shell) { self.shell = shell }

    private var provider: SessionProvider {
        get throws {
            guard let provider = shell.configuration.session else {
                throw BridgeError(code: "no_session", message: "ShellConfiguration.session is not set")
            }
            return provider
        }
    }

    /// Screens that ask at the same time share one request. After a 401 only a forced one will do.
    func getAccessToken(_ params: AccessTokenParams, from screen: ScreenHandle) async throws -> AccessToken {
        let force = params.forceRefresh ?? false
        if let refreshing, refreshing.forced || !force { return try await refreshing.task.value }
        let provider = try provider
        let task = Task { try await provider.accessToken(forceRefresh: force) }
        refreshing = (task, force)
        defer { if refreshing?.task == task { refreshing = nil } }
        return try await task.value
    }

    /// Whoever asks from now on is another user than the one the refresh under way is for.
    func forgetRefresh() { refreshing = nil }

    func login(from screen: ScreenHandle) async throws -> SessionResult {
        await shell.presentationsSettle()
        let loggedIn = try await provider.login(from: shell.topViewController)
        shell.sessionChanged(loggedIn: loggedIn)
        return SessionResult(loggedIn: loggedIn)
    }

    func logout(from screen: ScreenHandle) async throws {
        try await provider.logout()
        shell.sessionChanged(loggedIn: false)
    }
}

final class ShellStore: StoreModule {
    private let store: SharedStore
    private let offline: Offline

    init(shell: Shell) {
        store = shell.store
        offline = shell.offline
    }

    func get(_ params: StoreKeyParams, from screen: ScreenHandle) -> StoreValue { StoreValue(value: store[params.key] ?? NSNull()) }
    func set(_ params: StoreSetParams, from screen: ScreenHandle) { store.set(params.key, params.value, from: screen) }
    func getQuery(_ params: QueryHashParams, from screen: ScreenHandle) async -> QueryLookup {
        if let entry = store.query(params.hash) { return QueryLookup(entry: entry) }
        return QueryLookup(entry: params.offline == true ? await offline.query(params.hash) : nil)
    }

    func setQuery(_ params: QueryEntry, from screen: ScreenHandle) {
        if screen.missedSessionChange { return }
        if store.setQuery(params, from: screen), params.offline == true { offline.post { try $0.queries.write(params) } }
    }

    func invalidateQueries(_ params: QueryInvalidateParams, from screen: ScreenHandle) {
        store.invalidateQueries(keyPrefix: params.keyPrefix, from: screen)
        offline.post { $0.queries.invalidate(keyPrefix: params.keyPrefix) }
    }
}

final class ShellOutbox: OutboxModule {
    private let offline: Offline
    init(offline: Offline) { self.offline = offline }

    private func change(_ block: @escaping (Outbox) throws -> Void) async throws {
        try await offline.use { try block($0.outbox) }
        offline.writesChanged()
    }

    func add(_ params: PendingWrite, from screen: ScreenHandle) async throws {
        // The page may still be the last user's.
        if screen.missedSessionChange { throw BridgeError(code: "session_changed", message: "another user may have logged in") }
        try await change { try $0.add(params) }
    }

    func list(from screen: ScreenHandle) async throws -> PendingWrites { PendingWrites(writes: try await offline.use { $0.outbox.writes }) }

    func take(from screen: ScreenHandle) async throws -> NextWrite {
        if screen.missedSessionChange { return NextWrite(busy: true) }
        let id = screen.id
        return try await offline.use { $0.outbox.take(by: id) }
    }

    func finish(_ params: WriteOutcomeParams, from screen: ScreenHandle) async throws {
        let id = screen.id
        try await change { try $0.finish(params, by: id) }
    }

    func retry(_ params: WriteParams, from screen: ScreenHandle) async throws { try await change { try $0.retry(params.id) } }
    func remove(_ params: WriteParams, from screen: ScreenHandle) async throws { try await change { $0.remove(params.id) } }
}

final class ShellApp: AppModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func openExternal(_ params: OpenUrlParams, from screen: ScreenHandle) async throws {
        guard let url = URL(string: params.url), url.scheme != nil else {
            throw BridgeError(code: "bad_params", message: "not an absolute URL: \(params.url)")
        }
        try await shell.openExternal(url)
    }

    func setLocale(_ params: SetLocaleParams, from screen: ScreenHandle) throws { try shell.setLocale(params.locale) }

    func openSettings(from screen: ScreenHandle) {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }
}

final class ShellHaptics: HapticsModule {
    func impact(_ params: ImpactParams, from screen: ScreenHandle) {
        let style: UIImpactFeedbackGenerator.FeedbackStyle = switch params.style {
        case .light: .light
        case .medium: .medium
        case .heavy: .heavy
        case .soft: .soft
        case .rigid: .rigid
        }
        UIImpactFeedbackGenerator(style: style).impactOccurred()
    }

    func selection(from screen: ScreenHandle) {
        UISelectionFeedbackGenerator().selectionChanged()
    }

    func notification(_ params: NotificationFeedbackParams, from screen: ScreenHandle) {
        let type: UINotificationFeedbackGenerator.FeedbackType = switch params.type {
        case .success: .success
        case .warning: .warning
        case .error: .error
        }
        UINotificationFeedbackGenerator().notificationOccurred(type)
    }
}
