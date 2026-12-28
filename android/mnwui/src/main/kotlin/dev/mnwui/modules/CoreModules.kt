package dev.mnwui.modules

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.HapticFeedbackConstants
import dev.mnwui.contract.AccessToken
import dev.mnwui.contract.AccessTokenParams
import dev.mnwui.contract.AppModule
import dev.mnwui.contract.BackGuardParams
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.CloseParams
import dev.mnwui.contract.HapticsModule
import dev.mnwui.contract.ImpactParams
import dev.mnwui.contract.ImpactStyle
import dev.mnwui.contract.NativeModuleSet
import dev.mnwui.contract.NavigationModule
import dev.mnwui.contract.NextWrite
import dev.mnwui.contract.NotificationFeedback
import dev.mnwui.contract.NotificationFeedbackParams
import dev.mnwui.contract.OpenParams
import dev.mnwui.contract.OpenResult
import dev.mnwui.contract.OpenUrlParams
import dev.mnwui.contract.OutboxModule
import dev.mnwui.contract.PendingWrite
import dev.mnwui.contract.PendingWrites
import dev.mnwui.contract.QueryEntry
import dev.mnwui.contract.QueryHashParams
import dev.mnwui.contract.QueryInvalidateParams
import dev.mnwui.contract.QueryLookup
import dev.mnwui.contract.ReplaceParams
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.ScreenModule
import dev.mnwui.contract.ScreenOptions
import dev.mnwui.contract.SessionModule
import dev.mnwui.contract.SessionResult
import dev.mnwui.contract.SetLocaleParams
import dev.mnwui.contract.StoreKeyParams
import dev.mnwui.contract.StoreModule
import dev.mnwui.contract.StoreSetParams
import dev.mnwui.contract.StoreValue
import dev.mnwui.contract.SwitchTabParams
import dev.mnwui.contract.TabBadgeParams
import dev.mnwui.contract.WriteOutcomeParams
import dev.mnwui.contract.WriteParams
import dev.mnwui.core.Outbox
import dev.mnwui.shell.Offline
import dev.mnwui.shell.Screen
import dev.mnwui.shell.SessionProvider
import dev.mnwui.shell.Shell
import dev.mnwui.shell.WebScreen
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async

internal fun defaultModules(shell: Shell) = NativeModuleSet(
    navigation = ShellNavigation(shell),
    screen = ShellScreen,
    ui = ShellUi(shell),
    haptics = ShellHaptics(shell),
    session = ShellSession(shell),
    store = ShellStore(shell),
    outbox = ShellOutbox(shell.offline),
    storage = KeystoreStorage(shell.activity.applicationContext),
    device = ShellDevice(shell),
    app = ShellApp(shell),
    notifications = ShellNotifications(shell),
)

internal class ShellNavigation(private val shell: Shell) : NavigationModule {
    private suspend fun placed(screen: ScreenHandle): Screen = (screen as Screen).also { shell.waitUntilPlaced(it) }

    override suspend fun push(params: OpenParams, screen: ScreenHandle): OpenResult = shell.open(params, placed(screen), forcePresent = false)
    override suspend fun present(params: OpenParams, screen: ScreenHandle): OpenResult = shell.open(params, placed(screen), forcePresent = true)
    override suspend fun prepare(params: OpenParams, screen: ScreenHandle) = shell.prepare(params, screen as Screen)
    override suspend fun replace(params: ReplaceParams, screen: ScreenHandle): OpenResult = shell.replace(placed(screen), params.url)
    override suspend fun pop(params: CloseParams, screen: ScreenHandle) = shell.close(placed(screen), params.result)
    override suspend fun popToRoot(screen: ScreenHandle) {
        placed(screen).stack?.popToRoot()
    }

    override suspend fun dismiss(params: CloseParams, screen: ScreenHandle) = shell.dismissModal(placed(screen), params.result)
    override suspend fun setResult(params: CloseParams, screen: ScreenHandle) {
        (screen as Screen).result = params.result
    }

    override suspend fun setTabBadge(params: TabBadgeParams, screen: ScreenHandle) = shell.setTabBadge(params.id, params.text)
    override suspend fun switchTab(params: SwitchTabParams, screen: ScreenHandle) = shell.selectTab(params.id)
    override suspend fun setBackGuard(params: BackGuardParams, screen: ScreenHandle) {
        (screen as Screen).guarded = params.enabled
    }
}

internal object ShellScreen : ScreenModule {
    override suspend fun setOptions(params: ScreenOptions, screen: ScreenHandle) = (screen as Screen).setOptions(params)
}

internal class ShellHaptics(private val shell: Shell) : HapticsModule {
    private fun perform(constant: Int) {
        shell.view.performHapticFeedback(constant)
    }

    // CONFIRM and REJECT need API 30; the nearest older constants stand in below that.
    private val recent = Build.VERSION.SDK_INT >= 30

    override suspend fun impact(params: ImpactParams, screen: ScreenHandle) = perform(
        when (params.style) {
            ImpactStyle.Light, ImpactStyle.Soft -> HapticFeedbackConstants.CLOCK_TICK
            ImpactStyle.Medium -> HapticFeedbackConstants.VIRTUAL_KEY
            ImpactStyle.Heavy, ImpactStyle.Rigid -> HapticFeedbackConstants.LONG_PRESS
        },
    )

    override suspend fun selection(screen: ScreenHandle) = perform(HapticFeedbackConstants.CLOCK_TICK)

    override suspend fun notification(params: NotificationFeedbackParams, screen: ScreenHandle) = perform(
        when (params.type) {
            NotificationFeedback.Success -> if (recent) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
            NotificationFeedback.Warning, NotificationFeedback.Error ->
                if (recent) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
        },
    )
}

internal class ShellSession(private val shell: Shell) : SessionModule {
    private var refreshing: Deferred<AccessToken>? = null
    private var isForced = false
    private val provider: SessionProvider
        get() = shell.configuration.session ?: throw BridgeException("no_session", "ShellConfiguration.session is not set")

    /** Screens that ask at the same time share one request. After a 401 only a forced one will do. */
    override suspend fun getAccessToken(params: AccessTokenParams, screen: ScreenHandle): AccessToken {
        val force = params.forceRefresh ?: false
        refreshing?.takeIf { it.isActive && (isForced || !force) }?.let { return it.await() }
        val provider = provider
        // MainScope has a SupervisorJob, so a failed refresh reaches only those who await it.
        val request = shell.scope.async { provider.accessToken(force) }
        refreshing = request
        isForced = force
        return request.await()
    }

    /** Whoever asks from now on is another user than the one the refresh under way is for. */
    fun forgetRefresh() {
        refreshing = null
    }

    override suspend fun login(screen: ScreenHandle): SessionResult {
        val loggedIn = provider.login(shell.activity)
        shell.sessionChanged(loggedIn)
        return SessionResult(loggedIn)
    }

    override suspend fun logout(screen: ScreenHandle) {
        provider.logout()
        shell.sessionChanged(false)
    }
}

internal class ShellStore(shell: Shell) : StoreModule {
    private val store = shell.store
    private val offline = shell.offline

    override suspend fun get(params: StoreKeyParams, screen: ScreenHandle) = StoreValue(store[params.key])
    override suspend fun set(params: StoreSetParams, screen: ScreenHandle) = store.set(params.key, params.value, screen)
    override suspend fun getQuery(params: QueryHashParams, screen: ScreenHandle) = QueryLookup(
        store.query(params.hash) ?: if (params.offline == true) offline.query(params.hash) else null,
    )

    override suspend fun setQuery(params: QueryEntry, screen: ScreenHandle) {
        if (screen.missedSessionChange) return
        if (store.setQuery(params, screen) && params.offline == true) offline.post { queries.write(params) }
    }

    override suspend fun invalidateQueries(params: QueryInvalidateParams, screen: ScreenHandle) {
        println("like: native invalidate ${params.keyPrefix}")
        store.invalidateQueries(params.keyPrefix, screen)
        offline.post { queries.invalidate(params.keyPrefix) }
    }
}

/** The page may still hold data of the last user. */
private val ScreenHandle.missedSessionChange get() = (this as? WebScreen)?.missedSessionChange == true

internal class ShellOutbox(private val offline: Offline) : OutboxModule {
    private suspend fun change(block: Outbox.() -> Unit) {
        offline.use { outbox.block() }
        offline.writesChanged()
    }

    override suspend fun add(params: PendingWrite, screen: ScreenHandle) {
        if (screen.missedSessionChange) throw BridgeException("session_changed", "another user may have logged in")
        change { add(params) }
    }

    override suspend fun list(screen: ScreenHandle) = PendingWrites(offline.use { outbox.writes })
    override suspend fun take(screen: ScreenHandle) =
        if (screen.missedSessionChange) NextWrite(busy = true) else offline.use { outbox.take(screen.id) }

    override suspend fun finish(params: WriteOutcomeParams, screen: ScreenHandle) = change { finish(params, screen.id) }
    override suspend fun retry(params: WriteParams, screen: ScreenHandle) = change { retry(params.id) }
    override suspend fun remove(params: WriteParams, screen: ScreenHandle) = change { remove(params.id) }
}

internal class ShellApp(private val shell: Shell) : AppModule {
    override suspend fun openExternal(params: OpenUrlParams, screen: ScreenHandle) {
        val url = Uri.parse(params.url)
        if (url.scheme == null) throw BridgeException("bad_params", "not an absolute URL: ${params.url}")
        shell.openExternal(url)
    }

    override suspend fun setLocale(params: SetLocaleParams, screen: ScreenHandle) = shell.setLocale(params.locale)

    override suspend fun openSettings(screen: ScreenHandle) {
        val app = Uri.fromParts("package", shell.activity.packageName, null)
        shell.activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app))
    }
}
