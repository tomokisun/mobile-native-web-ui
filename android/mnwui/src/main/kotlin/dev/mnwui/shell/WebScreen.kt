package dev.mnwui.shell

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.BitmapDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.webkit.WebView
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.isVisible
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.google.android.material.button.MaterialButton
import com.google.android.material.progressindicator.CircularProgressIndicator
import dev.mnwui.R
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.ButtonPressPayload
import dev.mnwui.contract.NativeEvent
import dev.mnwui.contract.OpenParams
import dev.mnwui.contract.Presentation
import dev.mnwui.contract.RenderParams
import dev.mnwui.contract.RuntimeErrorPayload
import dev.mnwui.contract.ScreenOptions
import dev.mnwui.contract.ScreenState
import dev.mnwui.contract.WebEvent
import dev.mnwui.web.ScreenWebView
import dev.mnwui.web.ScreenWebViewOwner
import dev.mnwui.web.WebEnvironment
import dev.mnwui.web.WebViewHost
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import com.google.android.material.R as MaterialR

/**
 * A screen drawn by React. It owns a WebView while it is in the live window; outside it
 * keeps a picture and the state to draw the same screen again.
 */
internal class WebScreen(
    private val context: Context, private val shell: Shell,
    id: String, url: String, route: String, presentation: Presentation, openerId: String?, options: ScreenOptions,
    /** State saved before the activity was recreated. */
    restored: ScreenState? = null,
) : Screen(context, shell.colors, id, url, route, presentation, openerId, options), ScreenWebViewOwner {
    companion object {
        private const val ENGINE_MS = 3_000L
        /** Most pages are back sooner, and long before the user can go back to them. */
        private const val PICTURE_MS = 100L
    }

    override var phase = if (restored == null) ScreenPhase.Idle else ScreenPhase.Hibernated
        private set
    /** The web started, but its loader failed. That is the server or the network, not the bundle. */
    var didLoaderFail = false
        private set
    /** The skeleton is up while the loader still runs. */
    var onFallback: (() -> Unit)? = null
    /** Set while the app launches. The page, its skeleton, an error or the spinner is there now, or the screen has closed. */
    var onFirstContent: (() -> Unit)? = null
    private val adopted = CompletableDeferred<Unit>()
    var webView: ScreenWebView? = null
        private set

    private var isOpen = true
    private var isConfirming = false
    /** The last state the web reported. */
    var state: ScreenState? = restored
        private set
    /** How the page looked when it hibernated. As a bitmap it takes 10 MB on a phone, so only a screen that may be seen has it as one. */
    private var picture: ByteArray? = null
    /** The bitmap another thread reads now. */
    private var compressing: Bitmap? = null
    private var wantsLive = true
    private var generation = 0
    private val crashes = ArrayDeque<Long>()
    private val pendingEvents = mutableListOf<NativeEvent>()

    /** The page began to load before the last login or logout, so its data may be another user's. */
    var missedSessionChange = false
        private set
    private var settled = CompletableDeferred<Unit>()
    private var spinnerJob: Job? = null

    private val pictureView = ImageView(context).apply { scaleType = ImageView.ScaleType.FIT_START }
    private val spinner = CircularProgressIndicator(context).apply {
        isIndeterminate = true
        shell.colors?.let { setIndicatorColor(it.primary) }
        visibility = View.GONE
    }
    private var errorView: View? = null

    /** SwipeRefreshLayout only ever lays out its first child, so WebViews come and go in here. */
    private val webViewHost = WebViewHost(context)
    private val refresher = SwipeRefreshLayout(context).apply {
        isEnabled = false
        shell.colors?.let {
            setColorSchemeColors(it.primary)
            setProgressBackgroundColorSchemeColor(it.surfaceContainer)
        }
        // A sheet would take this for its scrolling child and leave every drag on the page to it.
        isNestedScrollingEnabled = false
        setOnRefreshListener(::refresh)
        setOnChildScrollUpCallback { _, _ -> webView?.webView?.canScrollVertically(-1) == true }
    }

    init {
        layout.keepsBodyClear = !shell.environment.pagesKnowInsets
        refresher.addView(webViewHost, ViewGroup.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        layout.body.addView(pictureView, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        layout.body.addView(refresher, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        layout.body.addView(spinner, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.CENTER))
        layout.body.addOnLayoutChangeListener { _, left, _, right, _, oldLeft, _, oldRight, _ ->
            val old = oldRight - oldLeft
            // Pictures of the page at another width would show it stretched.
            if (old > 0 && right - left != old) layout.body.post(::dropPicture)
        }
        layout.onTopInsetChanged = { shell.scope.launch { applyTopInset() } }
        layout.onButton = { button, item -> deliver(NativeEvent.ScreenButtonPress(ButtonPressPayload(button, item))) }
    }

    // region Drawing

    /** Draws the screen into a spare WebView. Does nothing while it is drawn or being drawn. */
    fun load() {
        if (!isOpen || phase == ScreenPhase.Loading || phase == ScreenPhase.Ready) return
        val restoring = phase == ScreenPhase.Hibernated
        phase = ScreenPhase.Loading
        didLoaderFail = false
        missedSessionChange = false
        settled = CompletableDeferred()
        val current = ++generation
        hideError()
        updateSpinner()
        shell.scope.launch { draw(current, restoring) }
        // Decoding it takes the time of the page.
        if (picture != null) shell.scope.launch {
            delay(PICTURE_MS)
            if (generation == current && phase == ScreenPhase.Loading) showPicture()
        }
    }

    private suspend fun draw(current: Int, restoring: Boolean) {
        val started = Metrics.now()
        try {
            val (taken, hit) = shell.pool.take()
            if (!isOpen || generation != current) return shell.pool.release(taken)
            adopt(taken)
            if (layout.topInset > 0) applyTopInset()
            if (generation != current) return
            val result = taken.calls.render(RenderParams(id, url, presentation, state, shell.store.snapshot(), shell.connectivity.isOnline))
            if (generation != current) return
            finish(ScreenPhase.Ready)
            shell.metrics.mark(
                if (restoring) "screen.restore" else "screen.render",
                "wv" to taken.id, "hit" to hit, "ms" to Metrics.now() - started, "frameVia" to result.frameVia.wire,
                "receivedAt" to result.receivedAt, "committedAt" to result.committedAt, "readyAt" to result.readyAt,
                source = this,
            )
            if (!wantsLive) hibernate()
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            if (generation == current) {
                val bridged = error as? BridgeException
                didLoaderFail = bridged?.code == "loader_failed"
                fail(bridged?.code ?: "other", bridged?.let { "${it.code}: ${it.message}" } ?: error.toString())
            }
        } finally {
            shell.replenishSpares()
        }
    }

    private fun adopt(taken: ScreenWebView) {
        webView = taken
        taken.owner = this
        adopted.complete(Unit)
        // A page in a layout that is gone has no size and gets no frames, so it cannot scroll to where it was.
        if (layout.parent != null && layout.isVisible) installWebView() else shell.pool.park(taken, shell.pageSize(this))
    }

    private fun finish(next: ScreenPhase) {
        phase = next
        updateSpinner()
        if (next == ScreenPhase.Ready) {
            dropPicture()
            webView?.drawn()
            val events = pendingEvents.toList()
            pendingEvents.clear()
            missedSessionChange = false
            events.forEach { webView?.bridge?.send(it) }
        }
        settled.complete(Unit)
        onFirstContent?.invoke()
    }

    /** True when the screen is drawn or has failed within [timeoutMs]. */
    suspend fun awaitSettled(timeoutMs: Long): Boolean = withTimeoutOrNull(timeoutMs) { settled.await() } != null

    /** Returns once the page that is ready is also in the frame on screen, or soon after. */
    suspend fun awaitDrawn() {
        val drawn = CompletableDeferred<Unit>()
        val content = webView?.webView ?: return
        content.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) {
                // It is in the next frame, so the one after may show it.
                content.postOnAnimation { content.postOnAnimation { drawn.complete(Unit) } }
            }
        })
        withTimeoutOrNull(100) { drawn.await() }
    }

    /** Moves the WebView from the parking layer into the screen, once the screen is on a stack. */
    fun installWebView() {
        val content = webView?.webView ?: return
        if (content.parent === webViewHost) return
        webViewHost.host(content)
        content.setOnScrollChangeListener { _, _, y, _, _ -> layout.onScroll(y) }
        layout.onScroll(content.scrollY)
        applyScrollOptions()
        layout.requestApplyInsets()
    }

    // endregion
    // region Live window

    fun setWantsLive(live: Boolean) {
        val wasLive = wantsLive
        wantsLive = live
        // A failed screen in view keeps its retry button. It loads again when the user comes back to it.
        if (live) {
            if (phase != ScreenPhase.Failed || !wasLive) load()
        } else if (phase == ScreenPhase.Ready) {
            shell.scope.launch { hibernate() }
        } else if (phase == ScreenPhase.Hibernated) {
            // It may have come to be the one a back gesture shows, or no longer be it.
            if (layout.isShown) showPicture() else if (shownPicture != null) shell.scope.launch {
                shell.hibernating.withLock { shownPicture?.let { compress(it) } }
            }
        }
    }

    /** Its data may be within reach now. */
    fun reconnected() {
        if (phase == ScreenPhase.Failed && didLoaderFail && wantsLive) load()
    }

    /** Draws the screen before it is in view, unless its page would not survive the way into the screen. */
    fun drawEarly() {
        if (!webViewHost.leavesWindow) setWantsLive(true)
    }

    private suspend fun hibernate() {
        val current = webView
        if (phase != ScreenPhase.Ready || current == null) return
        runCatching { current.calls.captureState() }.onSuccess { state = it }
        // One bitmap at a time: when memory runs out, several screens hibernate at once.
        shell.hibernating.withLock {
            // The user may have come back while the state was captured.
            if (wantsLive || phase != ScreenPhase.Ready || webView !== current) return
            val bitmap = current.draw(layout.color)
            pictureView.setImageBitmap(bitmap)
            phase = ScreenPhase.Hibernated
            detach()
            shell.metrics.mark("screen.hibernate", "wv" to current.id, source = this)
            if (bitmap != null) compress(bitmap)
        }
    }

    private suspend fun compress(bitmap: Bitmap) {
        // The one right below is what a back gesture shows.
        if (layout.isShown) return
        compressing = bitmap
        val bytes = withContext(Dispatchers.Default) {
            ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray()
        }
        compressing = null
        if (shownPicture !== bitmap) return bitmap.recycle()
        if (phase != ScreenPhase.Hibernated || layout.isShown) return
        dropPicture()
        picture = bytes
    }

    private val shownPicture get() = (pictureView.drawable as? BitmapDrawable)?.bitmap

    /** For when the screen may come into view before its page is there again. */
    fun showPicture() {
        val bytes = picture ?: return
        picture = null
        shell.scope.launch {
            val bitmap = withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size) } ?: return@launch
            if (isOpen && phase != ScreenPhase.Ready && phase != ScreenPhase.Failed && bitmap.width == pictureView.width) pictureView.setImageBitmap(bitmap)
        }
    }

    private fun dropPicture() {
        picture = null
        val shown = shownPicture
        pictureView.setImageBitmap(null)
        // Its memory would wait for the next collection.
        if (shown !== compressing) shown?.recycle()
    }

    private fun detach() {
        val current = webView ?: return
        webView = null
        shell.offline.release(id)
        val session = shell.sessions
        shell.pool.release(current) { method, params ->
            // The next user must not get what the last one did.
            if (session != shell.sessions || !shell.outlivesScreen(method)) throw BridgeException("screen_closed", method)
            shell.dispatch(method, params, this)
        }
    }

    /** The renderer died: draw the same screen again from the last known state. */
    override fun onTerminated() {
        generation++
        detach()
        val now = System.currentTimeMillis()
        crashes.removeAll { now - it > 30_000 }
        // Every change of the code may reload the page of a dev server.
        if (shell.devServer == null) crashes += now
        shell.metrics.mark("screen.recover", "crashes" to crashes.size, "visible" to (shell.topStack.top === this), source = this)
        if (crashes.size > 3) return fail("crashed", "the renderer keeps crashing")
        phase = ScreenPhase.Hibernated
        if (wantsLive) load()
    }

    override fun close() {
        isOpen = false
        generation++
        spinnerJob?.cancel()
        detach()
        dropPicture()
        settled.complete(Unit)
        onFirstContent?.invoke()
    }

    // endregion
    // region Bridge

    override suspend fun onCall(method: String, params: JSONObject): JSONObject? = shell.dispatch(method, params, this)

    override fun onEvent(event: WebEvent) {
        when (event) {
            is WebEvent.ScreenFallback -> {
                spinnerJob?.cancel()
                spinner.isVisible = false
                onFallback?.invoke()
                onFirstContent?.invoke()
            }
            is WebEvent.ScreenState -> {
                state = event.value
                shell.stateReported()
            }
            is WebEvent.ScreenKeyboard -> showKeyboard()
            is WebEvent.ScreenFailed -> fail("component_error", event.value.message, event.value)
            else -> Unit
        }
    }

    /** Chromium opens the keyboard only for a field the user touched. */
    private fun showKeyboard() {
        val content = webView?.webView ?: return
        if (this !in shell.topStack.inView) return
        content.requestFocus()
        WindowInsetsControllerCompat(shell.activity.window, content).show(WindowInsetsCompat.Type.ime())
    }

    override fun onLink(route: String) {
        shell.scope.launch { runCatching { shell.open(OpenParams(route), this@WebScreen, forcePresent = false) } }
    }

    override fun deliver(event: NativeEvent) {
        val current = webView
        // The loader may be waiting for this very data.
        val isAwaited = event is NativeEvent.StoreQueryChanged && phase == ScreenPhase.Loading
        if ((phase == ScreenPhase.Ready || isAwaited) && current != null) return current.bridge.send(event)
        if (event is NativeEvent.SessionChanged) missedSessionChange = true
        pendingEvents += event
    }

    override suspend fun confirmBack(): Boolean {
        val current = webView
        if (!guarded || phase != ScreenPhase.Ready || current == null) return true
        // The page is still asking about the last time.
        if (isConfirming) return false
        isConfirming = true
        return runCatching { current.calls.confirmBack().allow }.getOrDefault(true).also { isConfirming = false }
    }

    /** Makes room for the large title. */
    private suspend fun applyTopInset() {
        val inset = layout.topInset
        val density = context.resources.displayMetrics.density
        refresher.setProgressViewOffset(true, inset, inset + (64 * density).toInt())
        webView?.setTopInset(inset / density)
    }

    // endregion
    // region Options, spinner and errors

    override fun setOptions(next: ScreenOptions) {
        super.setOptions(next)
        applyScrollOptions()
    }

    private fun applyScrollOptions() {
        refresher.isEnabled = options.pullToRefresh == true
        webView?.webView?.overScrollMode = if (options.bounces == false) View.OVER_SCROLL_NEVER else View.OVER_SCROLL_IF_CONTENT_SCROLLS
    }

    private fun refresh() {
        shell.scope.launch {
            runCatching { webView?.calls?.refresh() }
            refresher.isRefreshing = false
        }
    }

    /** Short waits show nothing, so a fast screen never flashes a spinner. */
    private fun updateSpinner() {
        spinnerJob?.cancel()
        spinner.isVisible = false
        if (phase != ScreenPhase.Loading || pictureView.drawable != null) return
        spinnerJob = shell.scope.launch {
            if (onFirstContent != null) withTimeoutOrNull(ENGINE_MS) { adopted.await() }
            delay(300)
            spinner.isVisible = phase == ScreenPhase.Loading && pictureView.drawable == null
            onFirstContent?.invoke()
        }
    }

    private fun fail(reason: String, message: String, thrown: RuntimeErrorPayload? = null) {
        shell.metrics.mark("screen.failed", "reason" to reason, "message" to message, "error" to thrown?.let { it.name ?: "Error" }, "stack" to thrown?.stack, source = this)
        detach()
        finish(ScreenPhase.Failed)
        dropPicture()
        hideError()
        errorView = (if (reason == WebEnvironment.TOO_OLD) makeUpdateView() else makeErrorView(message)).also { layout.body.addView(it, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)) }
    }

    private fun hideError() {
        errorView?.let(layout.body::removeView)
        errorView = null
    }

    private fun makeErrorView(message: String): View {
        val explanation = if (shell.devServer == null) context.getText(R.string.mnwui_error_message) else message
        return makeMessageView(R.string.mnwui_error_title, explanation, R.string.mnwui_retry) {
            crashes.clear()
            load()
        }
    }

    private fun makeUpdateView(): View =
        makeMessageView(R.string.mnwui_webview_title, context.getText(R.string.mnwui_webview_message), R.string.mnwui_webview_update) {
            // Without a store there is nothing to open.
            runCatching { shell.openExternal(WebEnvironment.updatePage(context)) }
        }

    private fun makeMessageView(title: Int, message: CharSequence, button: Int, onClick: () -> Unit): View {
        val pad = (24 * context.resources.displayMetrics.density).toInt()
        val text = { text: CharSequence, appearance: Int ->
            TextView(context).apply {
                setText(text)
                setTextAppearance(appearance)
                gravity = Gravity.CENTER
                shell.colors?.let { setTextColor(it.onSurface) }
            }
        }
        return LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(pad, pad, pad, pad)
            addView(text(context.getText(title), MaterialR.style.TextAppearance_Material3_TitleLarge))
            addView(text(message, MaterialR.style.TextAppearance_Material3_BodyMedium))
            addView(
                MaterialButton(context).apply {
                    setText(button)
                    shell.colors?.let {
                        backgroundTintList = ColorStateList.valueOf(it.primary)
                        setTextColor(it.onPrimary)
                    }
                    setOnClickListener { onClick() }
                },
                LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = pad },
            )
        }
    }

    // endregion
}
