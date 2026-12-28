package dev.mnwui.shell

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.ViewTreeObserver
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContract
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.view.ViewCompat
import androidx.core.view.ViewGroupCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.doOnLayout
import androidx.core.view.isVisible
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewOutcomeReceiver
import androidx.webkit.WebViewStartUpConfig
import androidx.webkit.WebViewStartUpResult
import androidx.webkit.WebViewStartupException
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.color.MaterialColors
import com.google.android.material.navigation.NavigationBarView
import com.google.android.material.navigationrail.NavigationRailView
import dev.mnwui.contract.AppState
import dev.mnwui.contract.AppStatePayload
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.DeepLinkPayload
import dev.mnwui.contract.InternalMnwuiApi
import dev.mnwui.contract.Manifest
import dev.mnwui.contract.NativeEvent
import dev.mnwui.contract.NativeModuleSet
import dev.mnwui.contract.NavigationResultPayload
import dev.mnwui.contract.NetworkPayload
import dev.mnwui.contract.NotificationPayload
import dev.mnwui.contract.OpenParams
import dev.mnwui.contract.OpenResult
import dev.mnwui.contract.Presentation
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.ScreenOptions
import dev.mnwui.contract.ScreenState
import dev.mnwui.contract.SessionResult
import dev.mnwui.contract.ShellLanguage
import dev.mnwui.contract.TextDirection
import dev.mnwui.core.ExtensionSet
import dev.mnwui.core.RouteTable
import dev.mnwui.core.SharedStore
import dev.mnwui.core.UpdateResult
import dev.mnwui.core.translated
import dev.mnwui.core.updateFailure
import dev.mnwui.modules.PageUi
import dev.mnwui.modules.ShellSession
import dev.mnwui.modules.defaultModules
import dev.mnwui.push.PushNotifications
import dev.mnwui.web.SparePool
import dev.mnwui.web.WebEnvironment
import dev.mnwui.web.isDebuggable
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import com.google.android.material.R as MaterialR

/**
 * Owns the native stacks, the WebViews behind them and the bridge modules.
 * Create it after `super.onCreate`, with a `Theme.Material3` theme on the activity.
 */
class Shell(val activity: ComponentActivity, val configuration: ShellConfiguration = ShellConfiguration()) {
    companion object {
        /** Compared with `minShellVersion` in the manifest. */
        const val VERSION = "0.1.0"
        private const val STATE_KEY = "dev.mnwui.shell"
        /** Strings travel as UTF-16 and all of an app's transactions share 1 MB. */
        private const val MAX_SAVED_CHARS = 200_000
        /** The Material window sizes: medium width, and compact height. */
        private const val RAIL_WIDTH_DP = 600
        private const val RAIL_HEIGHT_DP = 480
        /** The Material expanded width. */
        private const val SPLIT_WIDTH_DP = 840
        private const val REWARM_MS = 10_000L
        private const val PREPARED_MS = 1_000L
        private const val UNMATCHED = "unmatched"
        private const val FIRST_SCREEN_MS = 60_000L
        private const val SYSTEM_RECREATES_MS = 1_000L
        private val OUTLIVES_SCREEN = setOf("outbox.add", "navigation.setTabBadge", "notifications.setBadge", "notifications.clear")
        private val ABSOLUTE = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:.*")

        /** Loads the WebView engine off the main thread. Call it from `Application.onCreate`. */
        fun prewarm(context: Context) {
            val configuration = WebViewStartUpConfig.Builder(Dispatchers.IO.asExecutor()).build()
            WebViewCompat.startUpWebView(context.applicationContext, configuration, object : WebViewOutcomeReceiver<WebViewStartUpResult, WebViewStartupException> {
                override fun onResult(result: WebViewStartUpResult) = Unit

                // The first WebView starts the engine itself, or reports why it cannot.
                override fun onError(error: WebViewStartupException) = Unit
            })
        }

        /** Starts with exactly one slash. With two, URL parsers read the first segment as a host. */
        private fun rooted(path: String) = "/" + path.trimStart('/', '\\')

        /** `myapp://items/1` and `https://example.com/items/1` both open `/items/1`. */
        @InternalMnwuiApi
        fun routeFrom(url: Uri): String {
            val web = url.scheme == "https" || url.scheme == "http"
            val host = if (web || url.encodedAuthority.isNullOrEmpty()) "" else "/${url.encodedAuthority}"
            val path = rooted(host + url.encodedPath.orEmpty())
            return url.encodedQuery?.let { "$path?$it" } ?: path
        }
    }

    private val kept = ViewModelProvider(activity)[KeptState::class.java]
    val store: SharedStore get() = kept.store

    /** Install this with `setContentView`. */
    val view = FrameLayout(activity)

    internal val scope = MainScope()
    internal val metrics = Metrics(configuration.onMetric)
    /** Whatever answers at that address could use the whole bridge, so only a debug build loads it. */
    internal val devServer = configuration.devServer?.takeIf {
        activity.isDebuggable.also { allowed -> if (!allowed) Log.e("mnwui", "ShellConfiguration.devServer is ignored in release builds") }
    }
    private val updates = configuration.updates.takeIf { devServer == null }?.let { BundleUpdates.of(activity, configuration.webAssets, it) }
    private val bundleManifest = configuration.manifest ?: updates?.directory?.let(::readManifest) ?: readManifest(activity, configuration.webAssets)
    private val appLanguage = AppLanguage(activity, bundleManifest)

    /** The language of the app. Null when the bundle does not declare its languages. */
    val language: ShellLanguage? = appLanguage.current

    /** The activity with resources in [language]. Native screens take their texts and dialogs from it. */
    val context: Context = appLanguage.context
    internal val manifest: Manifest = bundleManifest.translated(language?.locale)
    internal val colors = ShellColors.of(activity, manifest.theme.takeIf { configuration.followsWebTheme })
    internal val environment =
        WebEnvironment(activity.applicationContext, configuration.webAssets, updates?.directory, devServer, language, metrics)
    internal val pool = SparePool(activity, scope, environment, configuration.spareCount, ::openExternal, PageUi(this))
    /** The server may have answered in the last language, so saved data goes with it as it does with a bundle. */
    internal val offline = Offline.of(activity, configuration.session?.userId, listOfNotNull(manifest.bundleVersion, language?.locale).joinToString(" "))
    internal val connectivity = Connectivity(activity, ::networkChanged)
    private val onWritesChanged = { broadcast(NativeEvent.OutboxChanged(), null) }
    internal val modules: NativeModuleSet = defaultModules(this).also(configuration.configureModules)
    private val extensions = ExtensionSet(configuration.extensions(this))

    /** Counts logins and logouts. */
    internal var sessions = 0
        private set

    private val launchedAt = Metrics.now()
    internal var routes = RouteTable(manifest.routes)
    private val screens = HashMap<String, Screen>()
    private val stacks: List<ScreenStack>
    private val modals = mutableListOf<ModalView>()
    private var selected = 0
    private val savedModals: JSONArray?
    private val isRestored: Boolean
    private var isKeyboardShown = false
    private var rewarm: Job? = null
    /** Drawn for the link under the finger, and not opened yet. */
    private var prepared: WebScreen? = null
    private var preparedExpiry: Job? = null
    private var tabChange: Job? = null
    private val trimCallbacks = TrimCallbacks()
    private val lateState = LateState(activity.noBackupFilesDir)

    private val content = FrameLayout(context)
    private val main = LinearLayout(context)
    private val overlay = FrameLayout(context)
    /** At the bottom, or a rail at the start where the window is wide or has little height to spare. */
    private var tabBar: NavigationBarView? = null
    /** By the index of their tab. The bar that takes the place of another one shows them too. */
    private val badges = mutableMapOf<Int, String>()

    /** Tabs that show their first screen beside the others while there is room. */
    internal var splitTabs = manifest.tabs.filter { it.split == true }.map { it.id }.toSet()
        set(value) {
            field = value
            splitStacks(activity.resources.configuration)
        }

    private val back = object : OnBackPressedCallback(false) {
        private val canPreview get() = topStack.canGoBack && topStack.top?.guarded != true
        override fun handleOnBackProgressed(backEvent: BackEventCompat) {
            if (canPreview) topStack.previewBack(backEvent)
        }

        override fun handleOnBackCancelled() {
            if (canPreview) topStack.cancelPreview()
        }

        override fun handleOnBackPressed() = goBack()
    }

    init {
        metrics.telemetry = configuration.telemetry.takeIf { configuration.devServer == null }?.let { startTelemetry(activity, it, manifest.bundleVersion) }
        if (updates?.updater?.takeReverted() == true) metrics.mark("update.reverted")
        activity.enableEdgeToEdge()
        environment.capabilities = extensions.capabilities
        store.broadcast = ::broadcast
        offline.listeners += onWritesChanged
        language?.let {
            view.layoutDirection = if (it.direction == TextDirection.Rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
            // The server may have answered in the last language.
            if (kept.locale != null && kept.locale != it.locale) store.clearQueries()
            kept.locale = it.locale
        }

        val saved = activity.savedStateRegistry.consumeRestoredStateForKey(STATE_KEY)?.let(lateState::restore)?.let(::JSONObject)
        savedModals = saved?.optJSONArray("modals")
        isRestored = saved != null
        selected = saved?.optInt("tab")?.takeIf { it in manifest.tabs.indices } ?: 0
        val roots = if (manifest.tabs.isEmpty()) listOf("/") else manifest.tabs.map { it.url }
        val savedStacks = saved?.optJSONArray("stacks")?.takeIf { it.length() == roots.size }
        stacks = roots.mapIndexed { index, url ->
            ScreenStack(context, this).apply {
                setInitial(savedStacks?.optJSONArray(index)?.let(::restoreStack) ?: listOf(makeScreen(url, Presentation.TabRoot, null)))
            }
        }
        activity.savedStateRegistry.registerSavedStateProvider(STATE_KEY) { lateState.save(saveState()) }

        main.addView(content)
        placeTabBar(activity.resources.configuration)
        splitStacks(activity.resources.configuration)
        // Before Android 11 a view gets the insets its sibling has left over: a screen on top of another heard of no system bars.
        ViewGroupCompat.installCompatInsetsDispatch(view)
        // Runs before the screens get the same insets.
        ViewCompat.setOnApplyWindowInsetsListener(main) { _, insets ->
            isKeyboardShown = insets.isVisible(WindowInsetsCompat.Type.ime())
            applyTabBar()
            insets
        }
        val fill = FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)
        view.addView(pool.parking, FrameLayout.LayoutParams(fill))
        view.addView(main, FrameLayout.LayoutParams(fill))
        view.addView(overlay, FrameLayout.LayoutParams(fill))
        stacks.forEach { content.addView(it, FrameLayout.LayoutParams(fill)) }

        activity.onBackPressedDispatcher.addCallback(activity, back)
        observeActivity()
        devServer?.let { DevConnection(it, this) }
    }

    /** Warms the first WebView and draws the first screen. */
    fun start() {
        (currentStack.top as? WebScreen)?.let(::holdLaunchScreen)
        pool.replenish()
        showSelectedTab()
        // Sheets are placed relative to the size of the shell.
        savedModals?.let { saved -> view.doOnLayout { scope.launch { restoreModals(saved) } } }
        PushNotifications.attach(this)
        // A restored activity still carries the intent that once started it.
        if (!isRestored) openNotification(activity.intent)
        activity.addOnNewIntentListener(::openNotification)
        val first = currentStack.top as? WebScreen ?: return
        first.onFallback = { updates?.updater?.setWaiting(true) }
        scope.launch {
            first.awaitSettled(FIRST_SCREEN_MS)
            first.onFallback = null
            metrics.mark("launch.firstReady", "ms" to Metrics.now() - launchedAt, "ok" to (first.phase == ScreenPhase.Ready), source = first)
            if (first.phase == ScreenPhase.Ready || first.didLoaderFail) {
                updates?.updater?.confirm()
            } else if (first.phase == ScreenPhase.Failed) {
                updates?.updater?.setWaiting(false)
            }
            checkForUpdatesIfDue()
        }
    }

    /**
     * Draws nothing until the first screen has something to show, so the system's launch screen, or the last picture
     * of an activity that is created again, stays instead of an empty shell. The first frames take long, and the main
     * thread, which the page needs to load, waits for them.
     */
    private fun holdLaunchScreen(first: WebScreen) {
        // The app starts the shell later, in a window that shows something else by now.
        if (view.isAttachedToWindow && activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) return
        // The app may take the shell out of its window before the first screen is there.
        val hold = ViewTreeObserver.OnPreDrawListener { first.onFirstContent == null || !view.isAttachedToWindow }
        first.onFirstContent = {
            first.onFirstContent = null
            view.viewTreeObserver.removeOnPreDrawListener(hold)
        }
        view.viewTreeObserver.addOnPreDrawListener(hold)
    }

    // region Updates

    /** Downloads a newer web bundle now. It runs from the next cold start. */
    suspend fun checkForUpdates(): UpdateResult {
        val updates = updates ?: return UpdateResult.UpToDate
        updates.checkedAt = SystemClock.elapsedRealtime()
        return runCatching { updates.updater.check() }
            .onSuccess { metrics.mark("update", "result" to it.name.replaceFirstChar(Char::lowercase)) }
            .onFailure { metrics.mark("update", "error" to it.toString(), "reason" to updateFailure(it)) }
            .getOrThrow()
    }

    private fun checkForUpdatesIfDue() {
        val interval = configuration.updates?.checkInterval?.inWholeMilliseconds ?: return
        val checkedAt = updates?.checkedAt
        if (checkedAt == null || SystemClock.elapsedRealtime() - checkedAt >= interval) scope.launch { runCatching { checkForUpdates() } }
    }

    // endregion
    // region Language

    /**
     * Keeps the language for the next launches and creates the activity again in it, with the same
     * screens. [tag] is one of the bundle's `locales`, or null to follow the device.
     */
    fun setLocale(tag: String?) {
        if (tag == language?.chosen) return
        appLanguage.choose(tag)
        scope.launch {
            // The system does it itself, unless the new language is what the device has anyway.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) delay(SYSTEM_RECREATES_MS)
            activity.recreate()
        }
    }

    // endregion
    // region Public navigation

    /** Opens a URL the way the route manifest says. Use it for deep links and notifications. */
    fun open(url: Uri) {
        scope.launch {
            runCatching { open(OpenParams(routeFrom(url)), null, forcePresent = false) }
            topStack.top?.deliver(NativeEvent.AppDeepLink(DeepLinkPayload(url.toString())))
        }
    }

    /** Opens the screen a tapped notification points to and tells it about the tap. */
    private fun openNotification(intent: Intent) {
        val notification = PushNotifications.takeOpened(intent, configuration.push) ?: return
        scope.launch {
            notification.url?.let { url ->
                // A screen on its way in would make the shell ignore this one.
                while (topStack.isOpening) delay(16)
                runCatching { open(OpenParams(routeFrom(Uri.parse(url))), null, forcePresent = false) }
            }
            topStack.top?.deliver(NativeEvent.NotificationsOpened(notification))
        }
    }

    internal val isInFront get() = activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)

    internal fun notificationReceived(notification: NotificationPayload) {
        scope.launch { topStack.top?.deliver(NativeEvent.NotificationsReceived(notification)) }
    }

    /** Opens a URL from a native screen. */
    suspend fun open(url: String, from: ScreenHandle?): OpenResult = open(OpenParams(url), from, forcePresent = false)

    /** Closes a screen, delivering [result] to the screen that opened it. */
    fun close(screen: ScreenHandle, result: Any? = null) {
        val target = screen as? Screen ?: return
        if (result != null) target.result = result
        val stack = target.stack ?: return
        if (stack.top !== target) return
        val modal = stack.modal
        scope.launch { if (stack.entries.size > 1) stack.pop() else if (modal != null) dismiss(modal) }
    }

    /** Tell the shell about a login or logout that happened outside the bridge. Either way the next user must not see data of the last one. */
    fun sessionChanged(loggedIn: Boolean) {
        sessions++
        (modules.session as? ShellSession)?.forgetRefresh()
        store.clearQueries()
        offline.sessionChanged(if (loggedIn) configuration.session?.userId else null)
        broadcast(NativeEvent.SessionChanged(SessionResult(loggedIn)), null)
    }

    val status: ShellStatus
        get() {
            val visible = topStack.inView
            val entries = allStacks.flatMap { it.entries }
            return ShellStatus(
                screens = entries.map { ShellStatus.Screen(it.id, it.url, it.presentation, it.phase, it in visible) },
                liveWebViews = entries.count { (it as? WebScreen)?.webView != null },
                spareWebViews = pool.count,
                warmSpareWebViews = pool.warmCount,
                hibernatedScreens = entries.count { it.phase == ScreenPhase.Hibernated },
                bundleVersion = manifest.bundleVersion,
            )
        }

    /** Ways to force conditions that are hard to reach by hand. Null in release builds of the app. */
    val debug: ShellDebug? = if (activity.isDebuggable) ShellDebug(this) else null

    // endregion
    // region For the app's own modules

    /** Sends one of the app's events to a screen, or to every screen that has a WebView. */
    fun send(event: NativeEvent, to: ScreenHandle? = null) {
        if (to == null) broadcast(event, null) else screens[to.id]?.deliver(event)
    }

    /** Keeps the display on while no other screen covers this one. */
    fun keepAwake(screen: ScreenHandle, enabled: Boolean) {
        screens[screen.id]?.keepsAwake = enabled
    }

    /** Starts another activity, or asks for a permission, and waits for its result. */
    suspend fun <I, O> launch(contract: ActivityResultContract<I, O>, input: I): O {
        val result = CompletableDeferred<O>()
        val launcher = activity.activityResultRegistry.register(UUID.randomUUID().toString(), contract) { result.complete(it) }
        try {
            launcher.launch(input)
            return result.await()
        } finally {
            launcher.unregister()
        }
    }

    /** An empty place for a file the web can load from [urlOf] until the app restarts. */
    fun newFile(extension: String): File = environment.newFile(extension)

    fun urlOf(file: File): String = environment.urlOf(file)

    /** The file behind a URL from [urlOf] or `pickImage`. */
    fun fileOf(url: String): File? = environment.fileOf(url)

    internal suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle): JSONObject? =
        extensions.dispatch(method, params, screen) { modules.dispatch(method, params, screen) }

    /** What changes data still counts when it arrives after its screen has closed. What acts on a screen does not. */
    internal fun outlivesScreen(method: String) =
        method in extensions || method.startsWith("store.") || method.startsWith("storage.") || method in OUTLIVES_SCREEN

    // endregion
    // region Opening

    internal suspend fun open(params: OpenParams, opener: ScreenHandle?, forcePresent: Boolean): OpenResult {
        val received = Metrics.now()
        if (ABSOLUTE.matches(params.url)) {
            openExternal(Uri.parse(params.url))
            return OpenResult()
        }
        val presentation = presentationOf(params, forcePresent)

        if (presentation == Presentation.External) {
            val base = configuration.externalBaseUrl ?: throw BridgeException("bad_params", "externalBaseUrl is needed to open ${params.url}")
            openExternal(Uri.parse(base.trimEnd('/') + rooted(params.url)))
            return OpenResult()
        }
        if (presentation == Presentation.TabRoot) {
            val index = manifest.tabs.indexOfFirst { RouteTable.pathOf(it.url) == RouteTable.pathOf(params.url) }
            if (index >= 0) {
                selectTab(index)
                return OpenResult()
            }
        }

        val stack = (opener as? Screen)?.stack ?: topStack
        if (stack.isReplacing) {
            while (stack.isReplacing) delay(16)
            // The new screen has the id of the one that asked. Neither is left when the user went back.
            val current = opener?.let { screens[it.id] ?: return OpenResult() }
            return open(params, current, forcePresent)
        }
        if (stack.isOpening) return OpenResult()
        // The second tap of two fast ones can get here after the first screen has arrived.
        if (opener != null && opener !== topStack.top && (params.tappedAt ?: received) < stack.openedAt) return OpenResult()
        // A row of a list with its detail beside it: the next detail takes the place of the last one.
        val isFromList = opener != null && presentation == Presentation.Push && opener === stack.entries.first()
        stack.isOpening = true
        val screen: Screen
        try {
            if (isFromList && stack.isSplit && stack.entries.size > 1) {
                val detail = stack.top!!
                if (stack.entries.size == 2 && detail.url == params.url) return OpenResult(detail.id)
                if (detail.guarded && !detail.confirmBack()) return OpenResult()
            }
            val ahead = takePrepared(params.url, presentation, opener)
            val hit = ahead != null || pool.warmCount > 0
            screen = ahead ?: makeScreen(params.url, presentation, opener?.id)
            (screen as? WebScreen)?.load()
            val below = topStack.top as? WebScreen
            val inTime = (screen as? WebScreen)?.awaitSettled(configuration.readyTimeout.inWholeMilliseconds) ?: true
            // The user may have left the opener while its next screen was being drawn.
            if (opener is Screen && (opener.isLeaving || opener.id !in screens)) {
                onClosed(listOf(screen))
                return OpenResult()
            }
            val startedAt = Metrics.now()
            metrics.mark(
                "push",
                "presentation" to presentation.wire, "via" to if (inTime) "ready" else "timeout", "spareHit" to hit, "ahead" to (ahead != null),
                "tapToPush" to (params.tappedAt?.let { startedAt - it } ?: -1.0), "nativeToPush" to startedAt - received,
                source = screen,
            )
            if (presentation == Presentation.Modal || presentation == Presentation.Sheet) {
                present(listOf(screen), presentation)
            } else {
                // Without an opener the screen goes where the user is by now, which may no longer be the modal it started from.
                while (opener == null && modals.any { it.isClosing }) delay(16)
                // The device may have opened or folded by now.
                if (isFromList && stack.isSplit) stack.replaceDetails(screen) else (if (opener == null) topStack else stack).push(screen)
            }
            stack.openedAt = Metrics.now()
            // Drawing it blocks the main thread, so not while the user waits for the next screen.
            below?.saveSnapshot()
        } finally {
            stack.isOpening = false
            replenishSpares()
        }
        return OpenResult(screen.id)
    }

    private fun presentationOf(params: OpenParams, forcePresent: Boolean): Presentation {
        // A URL without a route opens too, and shows the error screen the user can go back from.
        val presentation = params.presentation ?: routes.match(params.url)?.route?.presentation ?: Presentation.Push
        return if (forcePresent && (presentation == Presentation.Push || presentation == Presentation.TabRoot)) Presentation.Modal else presentation
    }

    /** A finger is on a link. Draws the screen behind it, so that it can slide in as soon as the finger is up. */
    internal fun prepare(params: OpenParams, opener: Screen) {
        val route = routes.match(params.url)?.route ?: return
        val presentation = presentationOf(params, forcePresent = false)
        if (route.preload != true || route.native != null || presentation == Presentation.External || presentation == Presentation.TabRoot) return
        val stack = opener.stack ?: return
        if (pool.warmCount == 0 || opener.isLeaving || opener !in stack.inView || stack.isOpening) return
        dropPrepared()
        prepared = (makeScreen(params.url, presentation, opener.id) as? WebScreen)?.also(WebScreen::load)
        preparedExpiry = scope.launch {
            delay(PREPARED_MS)
            dropPrepared()
            replenishSpares()
        }
    }

    private fun takePrepared(url: String, presentation: Presentation, opener: ScreenHandle?): WebScreen? {
        val screen = prepared ?: return null
        if (screen.url != url || screen.presentation != presentation || screen.openerId != opener?.id || screen.phase == ScreenPhase.Failed) {
            dropPrepared()
            return null
        }
        preparedExpiry?.cancel()
        prepared = null
        return screen
    }

    private fun dropPrepared() {
        preparedExpiry?.cancel()
        prepared?.let {
            screens.remove(it.id)
            it.close()
        }
        prepared = null
    }

    private fun makeScreen(
        url: String, presentation: Presentation, openerId: String?, id: String = UUID.randomUUID().toString(), restored: ScreenState? = null,
    ): Screen {
        val match = routes.match(url)
        val options = match?.route?.options ?: ScreenOptions()
        val route = match?.route?.pattern ?: UNMATCHED
        val native = match?.route?.native?.let(configuration.nativeScreens::get)
        val screen = if (native != null) {
            NativeScreen(context, colors, id, url, route, presentation, openerId, options).also {
                it.setContent(native(NativeScreenContext(it, match.params, this)))
            }
        } else {
            WebScreen(context, this, id, url, route, presentation, openerId, options, restored)
        }
        screens[id] = screen
        return screen
    }

    /** How large the page of a screen that is not in view will be. Null when only its stack can tell. */
    internal fun pageSize(screen: WebScreen): Size? {
        screen.layout.takeIf { it.parent != null }?.let { return it.bodySize() }
        val insets = ViewCompat.getRootWindowInsets(view) ?: return null
        val isModal = screen.presentation == Presentation.Modal
        val isInTab = !isModal && topStack.modal == null
        // Beside a list the detail does not decide about the tab bar.
        val decides = if (currentStack.isSplit) currentStack.entries.first() else screen
        val bar = tabBar?.takeIf { isInTab && decides.options.tabBarHidden != true }
        val isRail = bar is NavigationRailView
        val height = when {
            screen.presentation == Presentation.Sheet -> return null
            isModal -> view.height
            topStack.modal != null -> topStack.height
            else -> main.height - (bar.takeIf { !isRail }?.height ?: 0)
        }
        val width = (view.width - (bar.takeIf { isRail }?.width ?: 0)).let { if (isInTab) currentStack.detailWidth(it) else it }
        if (width <= 0 || height <= 0 || bar?.height == 0 || bar?.width == 0) return null
        screen.layout.bottomIsCovered = bar != null && !isRail
        screen.layout.startIsCovered = bar != null && isRail
        if (isInTab) currentStack.placeInPane(screen)
        return screen.layout.bodySize(width, height, insets)
    }

    /** Refills the pool, unless a screen is on its way in; [open] calls this again once it arrived. */
    internal fun replenishSpares() {
        // Closing the shell ends draws in progress, and those come here too.
        if (activity.lifecycle.currentState == Lifecycle.State.DESTROYED) return
        if (prepared == null && allStacks.none { it.isOpening }) pool.replenish()
    }

    internal fun webScreen(id: String): WebScreen? = screens[id] as? WebScreen

    private suspend fun restoreModals(saved: JSONArray) {
        for (index in 0 until saved.length()) {
            val screens = restoreStack(saved.getJSONArray(index))
            present(screens, screens.first().presentation, animated = false)
        }
    }

    private suspend fun present(screens: List<Screen>, presentation: Presentation, animated: Boolean = true) {
        val covered = topStack
        val stack = ScreenStack(context, this)
        val modal = ModalView(context, this, stack, isSheet = presentation == Presentation.Sheet)
        stack.setInitial(screens)
        modals += modal
        overlay.addView(modal, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        view.requestApplyInsets()
        covered.isCovered = true
        stackChanged()
        modal.open(screens.first().options, animated)
        stack.isActive = true
    }

    /** A page may navigate as soon as it is drawn, before its own push has started or ended. Its calls go on in the order they came. */
    internal suspend fun waitUntilPlaced(screen: Screen) = screen.placing.withLock {
        while (screen.stack == null && screens[screen.id] === screen) delay(16)
        screen.stack?.awaitOpened(screen)
    }

    // endregion
    // region Closing

    private fun goBack() {
        val stack = topStack
        val top = stack.top ?: return
        val modal = stack.modal
        scope.launch {
            if (top.guarded && !top.confirmBack()) return@launch stack.cancelPreview()
            when {
                stack.canGoBack -> stack.pop()
                modal != null -> dismiss(modal)
                // As in the platform guidance, back on another tab's root returns to the first tab.
                else -> selectTab(0)
            }
        }
    }

    /** The arrow or the close button in the app bar. */
    internal fun onNavigateUp(screen: Screen) {
        scope.launch { if (!screen.guarded || screen.confirmBack()) close(screen) }
    }

    internal fun requestDismiss(modal: ModalView) {
        scope.launch {
            val guarded = modal.stack.entries.lastOrNull { it.guarded }
            if (guarded == null || guarded.confirmBack()) dismiss(modal)
        }
    }

    /** Closes the modal the screen is in. The result goes to whoever opened the modal. */
    internal fun dismissModal(screen: Screen, result: Any?) {
        val modal = screen.stack?.modal ?: return close(screen, result)
        if (result != null) modal.stack.entries.first().result = result
        scope.launch { dismiss(modal) }
    }

    private suspend fun dismiss(modal: ModalView) {
        // Modals opened on top of this one go away with it.
        val index = modals.indexOf(modal)
        if (index < 0) return
        val covering = modals.drop(index + 1)
        (covering + modal).forEach { closing -> closing.stack.entries.forEach { it.isLeaving = true } }
        covering.forEach { overlay.removeView(it) }
        modal.close()
        (covering.reversed() + modal).forEach(::onModalGone)
    }

    internal fun onModalGone(modal: ModalView) {
        if (!modals.remove(modal)) return
        modal.stack.isActive = false
        // Tab may have left the modal's last control, and then no view has the focus.
        val hadFocus = modal.hasFocus() || !view.isInTouchMode
        if (modal.hasFocus()) modal.closeKeyboard()
        overlay.removeView(modal)
        coverLayers()
        if (hadFocus) topStack.top?.takeFocus()
        onClosed(modal.stack.entries.reversed())
        topStack.isCovered = false
        stackChanged()
    }

    internal fun onClosed(closed: List<Screen>) {
        closed.forEach {
            screens.remove(it.id)
            it.close()
        }
        for (screen in closed) {
            val opener = screen.openerId?.let(screens::get) ?: continue
            opener.deliver(NativeEvent.NavigationResult(NavigationResultPayload(screen.id, screen.url, screen.result)))
        }
    }

    internal suspend fun replace(screen: Screen, url: String): OpenResult {
        val stack = screen.stack
        if (stack == null || stack.top !== screen) throw BridgeException("not_visible", "only the top screen can be replaced")
        if (stack.isOpening) return OpenResult()
        stack.isOpening = true
        stack.isReplacing = true
        try {
            // Keeping the id means the opener still gets the result of whatever ends up closing.
            val next = makeScreen(url, screen.presentation, screen.openerId, screen.id)
            screens[screen.id] = screen
            if (next is WebScreen) {
                next.load()
                next.awaitSettled(configuration.readyTimeout.inWholeMilliseconds)
            }
            // The user may have left while the next screen was being drawn.
            if (stack.top !== screen || screen.isLeaving || screens[screen.id] !== screen) {
                next.close()
                return OpenResult()
            }
            screens[screen.id] = next
            stack.replaceTop(next)
        } finally {
            stack.isOpening = false
            stack.isReplacing = false
            replenishSpares()
        }
        return OpenResult(screen.id)
    }

    // endregion
    // region Tabs

    internal suspend fun selectTab(id: String) {
        val index = manifest.tabs.indexOfFirst { it.id == id }
        if (index < 0) throw BridgeException("bad_params", "no tab $id")
        selectTab(index)
    }

    /** Shows a short text on a tab, such as an unread count. Null removes it. */
    fun setTabBadge(id: String, text: String?) {
        val index = manifest.tabs.indexOfFirst { it.id == id }
        if (index < 0) throw BridgeException("bad_params", "no tab $id")
        if (text == null) badges.remove(index) else badges[index] = text
        tabBar?.let { showBadge(it, index, text) }
    }

    private fun showBadge(bar: NavigationBarView, index: Int, text: String?) {
        if (text == null) return bar.removeBadge(index + 1)
        val badge = bar.getOrCreateBadge(index + 1)
        val count = text.toIntOrNull()
        badge.clearNumber()
        badge.clearText()
        if (count != null && count >= 0) badge.number = count else badge.text = text
    }

    /** Returns once the tab is on screen. */
    private suspend fun selectTab(index: Int) {
        modals.firstOrNull()?.let { dismiss(it) }
        // Goes through the listener, which shows the tab.
        tabBar?.selectedItemId = index + 1
        tabChange?.join()
    }

    /** The current tab stays until the next one is drawn, for as long as a push would wait. */
    private fun showTab(index: Int) {
        tabChange?.cancel()
        tabChange = null
        val screen = stacks[index].top as? WebScreen
        if (screen == null || screen.phase == ScreenPhase.Ready || screen.phase == ScreenPhase.Failed) {
            selected = index
            return showSelectedTab()
        }
        // A hidden stack has no size to draw in, so the next tab is drawn in place, under the current one.
        stacks.forEachIndexed { other, stack -> stack.isVisible = other == selected || other == index }
        if (index != selected) {
            stacks[index].translationZ = -1f
            stacks[index].importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        }
        tabChange = scope.launch {
            screen.setWantsLive(true)
            if (screen.awaitSettled(configuration.readyTimeout.inWholeMilliseconds)) screen.awaitDrawn()
            selected = index
            showSelectedTab()
        }
    }

    private fun placeTabBar(window: Configuration) {
        val old = tabBar
        val isRail = manifest.tabs.isNotEmpty() && (window.screenWidthDp >= RAIL_WIDTH_DP || window.screenHeightDp < RAIL_HEIGHT_DP)
        if (old != null && isRail == old is NavigationRailView) return
        main.orientation = if (isRail) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        content.layoutParams = if (isRail) LinearLayout.LayoutParams(0, MATCH_PARENT, 1f) else LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f)
        if (manifest.tabs.isEmpty()) return
        val bar = if (isRail) makeRail() else BottomNavigationView(context)
        fillTabBar(bar, old?.selectedItemId ?: (selected + 1))
        badges.forEach { (index, text) -> showBadge(bar, index, text) }
        old?.let(main::removeView)
        if (isRail) {
            main.addView(bar, 0, LinearLayout.LayoutParams(WRAP_CONTENT, MATCH_PARENT))
        } else {
            main.addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        }
        tabBar = bar
        layoutChanged()
    }

    private fun splitStacks(window: Configuration) {
        val hasRoom = window.screenWidthDp >= SPLIT_WIDTH_DP && window.screenHeightDp >= RAIL_HEIGHT_DP
        manifest.tabs.forEachIndexed { index, tab -> stacks[index].isSplit = hasRoom && tab.id in splitTabs }
        view.requestApplyInsets()
    }

    private fun makeRail() = NavigationRailView(context).apply {
        // Its own handling leaves out the cutout, which is beside the rail when a phone is on its side.
        ViewCompat.setOnApplyWindowInsetsListener(this) { rail, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val isRtl = rail.layoutDirection == View.LAYOUT_DIRECTION_RTL
            rail.setPadding(if (isRtl) 0 else bars.left, bars.top, if (isRtl) bars.right else 0, bars.bottom)
            insets
        }
    }

    private fun fillTabBar(bar: NavigationBarView, selectedItem: Int) {
        manifest.tabs.forEachIndexed { index, tab ->
            bar.menu.add(0, index + 1, index, tab.title).icon = Icons.find(context, tab.androidIcon, tab.systemIcon)
        }
        colors?.applyTo(bar)
        bar.labelVisibilityMode = NavigationBarView.LABEL_VISIBILITY_LABELED
        // Material 3's current navigation bar. The library still draws the earlier one.
        if (bar is BottomNavigationView) {
            val density = activity.resources.displayMetrics.density
            bar.itemActiveIndicatorWidth = (56 * density).toInt()
            bar.itemPaddingBottom = (19 * density).toInt()
        }
        bar.setItemTextAppearanceActiveBoldEnabled(false)
        bar.itemTextColor = ColorStateList(
            arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
            intArrayOf(MaterialColors.getColor(bar, MaterialR.attr.colorSecondary), MaterialColors.getColor(bar, MaterialR.attr.colorOnSurfaceVariant)),
        )
        bar.selectedItemId = selectedItem
        bar.setOnItemSelectedListener { item ->
            showTab(item.itemId - 1)
            true
        }
        bar.setOnItemReselectedListener {
            val stack = currentStack
            if (stack.canGoBack) {
                scope.launch { stack.popToStart() }
            } else {
                (stack.entries.first() as? WebScreen)?.webView?.webView?.let { web ->
                    android.animation.ObjectAnimator.ofInt(web, "scrollY", web.scrollY, 0).setDuration(ScreenStack.CLOSE_MS).start()
                }
            }
        }
    }

    private fun showSelectedTab() {
        stacks.forEachIndexed { index, stack ->
            stack.isVisible = index == selected
            stack.translationZ = 0f
            stack.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
            stack.isActive = index == selected && modals.isEmpty()
        }
        layoutChanged()
        stackChanged()
    }

    // endregion
    // region Live window

    private val currentStack get() = stacks[selected]
    private val allStacks get() = stacks + modals.map { it.stack }
    internal val topStack get() = modals.lastOrNull()?.stack ?: currentStack

    /**
     * Screens near the top of the current stacks keep a WebView; the rest hibernate. Other tabs
     * keep their top screen if it is alive, but are not drawn until selected.
     */
    internal fun stackChanged() {
        // Stacks report changes while the shell is still being built.
        if (view.childCount == 0) return
        for (stack in allStacks) {
            val active = stack === currentStack || stack.modal != null
            stack.entries.asReversed().forEachIndexed { depth, screen ->
                if (screen !is WebScreen) return@forEachIndexed
                if (active) screen.setWantsLive(depth < configuration.liveWindow || screen in stack.inView) else if (depth > 0) screen.setWantsLive(false)
            }
        }
        coverLayers()
        backStateChanged()
        metrics.mark("stack", "depth" to topStack.entries.size, "live" to status.liveWebViews, "spares" to pool.warmCount)
    }

    /** Neither TalkBack nor a keyboard may wander behind a modal. */
    private fun coverLayers() {
        val layers = listOf(main) + modals
        layers.forEach {
            val isTop = it === layers.last()
            it.importantForAccessibility = if (isTop) View.IMPORTANT_FOR_ACCESSIBILITY_AUTO else View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            it.takesFocus = isTop
        }
        topStack.top?.let { top -> layers.dropLast(1).forEach { passFocus(it, top) } }
    }

    /** Draws the top screens of [stack] that hibernated, before the stack has settled. */
    internal fun drawEarly(stack: List<Screen>) =
        stack.takeLast(configuration.liveWindow).asReversed().forEach { (it as? WebScreen)?.drawEarly() }

    internal fun backStateChanged() {
        if (view.childCount == 0) return
        val stack = topStack
        modals.forEach(ModalView::lockChanged)
        back.isEnabled = stack.canGoBack || stack.modal != null || stack.top?.guarded == true || selected != 0
    }

    /** Applies options that affect more than the screen itself. */
    internal fun layoutChanged() {
        if (tabBar == null || view.childCount == 0) return
        applyTabBar()
        view.requestApplyInsets()
    }

    private fun applyTabBar() {
        val bar = tabBar ?: return
        val isRail = bar is NavigationRailView
        // Beside a list the detail does not decide about the bar, and nowhere does a screen on its way out.
        val decides = currentStack.entries.let { entries -> if (currentStack.isSplit) entries.firstOrNull() else entries.lastOrNull { !it.isLeaving } }
        // The keyboard would push the bar up and leave little room for the screen. A rail stays where it is.
        val shown = (isRail || !isKeyboardShown) && decides?.options?.tabBarHidden != true
        bar.isVisible = shown
        stacks.flatMap { it.entries }.forEach {
            it.layout.bottomIsCovered = shown && !isRail
            it.layout.startIsCovered = shown && isRail
        }
    }

    internal fun handleMemoryWarning() {
        metrics.mark("app.memoryWarning")
        broadcast(NativeEvent.AppMemoryWarning(), null)
        pool.drain()
        val visible = topStack.inView
        allStacks.flatMap { it.entries }.forEach { if (it is WebScreen && it !in visible) it.setWantsLive(false) }
        rewarm?.cancel()
        rewarm = scope.launch {
            delay(REWARM_MS)
            pool.replenish()
        }
    }

    // endregion
    // region Activity

    private fun broadcast(event: NativeEvent, origin: ScreenHandle?) {
        // Screens that are being opened are not on a stack yet.
        screens.values.toList().forEach { if (it is WebScreen && it.webView != null && it !== origin) it.deliver(event) }
    }

    private fun networkChanged(online: Boolean) {
        broadcast(NativeEvent.AppNetwork(NetworkPayload(online)), null)
        if (online) allStacks.flatMap { it.entries }.forEach { (it as? WebScreen)?.reconnected() }
    }

    private fun observeActivity() {
        activity.lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) = lateState.started()

            override fun onResume(owner: LifecycleOwner) {
                report(AppState.Active)
                // The first check waits for the first screen.
                if (updates?.checkedAt != null) checkForUpdatesIfDue()
            }

            override fun onPause(owner: LifecycleOwner) = report(AppState.Inactive)
            override fun onStop(owner: LifecycleOwner) = report(AppState.Background)
            override fun onDestroy(owner: LifecycleOwner) = destroy()
        })
        activity.registerComponentCallbacks(trimCallbacks)
    }

    private fun report(state: AppState) {
        broadcast(NativeEvent.AppState(AppStatePayload(state)), null)
        // The process can end at any time from now on.
        if (state == AppState.Background) metrics.telemetry?.flush()
    }

    private inner class TrimCallbacks : ComponentCallbacks2 {
        // TRIM_MEMORY_UI_HIDDEN only says the app left the screen, which is no reason to drop WebViews.
        override fun onTrimMemory(level: Int) {
            if (level != ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) handleMemoryWarning()
        }

        override fun onConfigurationChanged(newConfig: Configuration) {
            placeTabBar(newConfig)
            splitStacks(newConfig)
        }

        @Deprecated("Deprecated in Java")
        override fun onLowMemory() = handleMemoryWarning()
    }

    private fun destroy() {
        // It outlives this shell when the activity is created again.
        store.broadcast = { _, _ -> }
        activity.unregisterComponentCallbacks(trimCallbacks)
        PushNotifications.detach(this)
        connectivity.close()
        offline.listeners -= onWritesChanged
        allStacks.flatMap { it.entries }.forEach(Screen::close)
        pool.close()
        scope.cancel()
    }

    internal fun stateReported() = lateState.changed(::saveState)

    /** Android crashes apps whose saved state is too large, so then only the stacks themselves are kept. */
    private fun saveState(): String =
        saveState(withContents = true).takeIf { it.length <= MAX_SAVED_CHARS } ?: saveState(withContents = false)

    private fun saveState(withContents: Boolean): String = JSONObject().put("tab", selected)
        .put("stacks", JSONArray(stacks.map { saveStack(it, withContents) }))
        .put("modals", JSONArray(modals.map { saveStack(it.stack, withContents) }))
        .toString()

    private fun saveStack(stack: ScreenStack, withContents: Boolean) = JSONArray(
        stack.entries.map { screen ->
            JSONObject().put("url", screen.url).put("id", screen.id).put("opener", screen.openerId)
                .put("presentation", screen.presentation.wire).put("state", (screen as? WebScreen)?.state?.takeIf { withContents }?.toJson())
        },
    )

    private fun restoreStack(saved: JSONArray): List<Screen> = List(saved.length()) { index ->
        val entry = saved.getJSONObject(index)
        makeScreen(
            entry.getString("url"), Presentation.fromJson(entry.getString("presentation")), entry.optString("opener").ifEmpty { null },
            entry.getString("id"), entry.optJSONObject("state")?.let(ScreenState::fromJson),
        )
    }

    // endregion

    internal fun openExternal(url: Uri) {
        try {
            if (url.scheme == "https" || url.scheme == "http") {
                CustomTabsIntent.Builder().build().launchUrl(activity, url)
            } else {
                // As in a browser, pages only reach what other apps offer to pages.
                activity.startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE))
            }
        } catch (_: RuntimeException) {
            // No app takes it, or the one that would is not open to others.
            throw BridgeException("unavailable", "no app opens $url")
        }
    }
}

/** What stays when Android creates the activity again, for example for another language. */
internal class KeptState : ViewModel() {
    val store = SharedStore()
    var locale: String? = null
}

/** Debug builds only. */
class ShellDebug internal constructor(private val shell: Shell) {
    /** Kills the renderer, as Android does under pressure. All WebViews of the app share it. */
    fun killVisibleWebView() {
        val visible = shell.status.screens.lastOrNull { it.isVisible } ?: return
        shell.webScreen(visible.id)?.webView?.webView?.webViewRenderProcess?.terminate()
    }

    fun simulateMemoryWarning(): Unit = shell.handleMemoryWarning()

    /** As if these tabs had `split` in the manifest. */
    fun splitTabs(ids: Set<String>) {
        shell.splitTabs = ids
    }
}
