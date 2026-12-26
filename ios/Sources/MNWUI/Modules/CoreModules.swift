import UIKit

extension NativeModuleSet {
    init(shell: Shell) {
        self.init(
            navigation: ShellNavigation(shell: shell), screen: ShellScreen(), ui: ShellUI(shell: shell), haptics: ShellHaptics(),
            session: ShellSession(shell: shell), store: ShellStore(store: shell.store), storage: KeychainStorage(),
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
    init(store: SharedStore) { self.store = store }

    func get(_ params: StoreKeyParams, from screen: ScreenHandle) -> StoreValue { StoreValue(value: store[params.key] ?? NSNull()) }
    func set(_ params: StoreSetParams, from screen: ScreenHandle) { store.set(params.key, params.value, from: screen) }
    func getQuery(_ params: QueryHashParams, from screen: ScreenHandle) -> QueryLookup { QueryLookup(entry: store.query(params.hash)) }
    func setQuery(_ params: QueryEntry, from screen: ScreenHandle) {
        if !screen.missedSessionChange { store.setQuery(params, from: screen) }
    }

    func invalidateQueries(_ params: QueryInvalidateParams, from screen: ScreenHandle) {
        store.invalidateQueries(keyPrefix: params.keyPrefix, from: screen)
    }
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
