package dev.mnwui.web

import android.content.Context
import android.net.Uri
import android.util.Size
import android.view.View
import android.webkit.WebChromeClient
import dev.mnwui.contract.BridgeException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Keeps WebViews with the runtime evaluated. They wait in [parking], a full-size layer under
 * the shell, so they lay out at screen size and keep drawing without being seen.
 */
internal class SparePool(
    private val activity: Context,
    private val scope: CoroutineScope,
    private val environment: WebEnvironment,
    private val capacity: Int,
    private val openExternal: (Uri) -> Unit,
    private val pageUi: WebChromeClient,
) {
    val parking = WebViewHost(activity).apply {
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }
    private val spares = mutableListOf<ScreenWebView>()
    /** Their screen is gone, and they end once they have said all. */
    private val finishing = mutableListOf<ScreenWebView>()
    private var failures = 0

    val count get() = spares.size
    val warmCount get() = spares.count { it.state == ScreenWebView.State.Warm }

    /**
     * A warm spare when there is one (a hit); otherwise waits for the next (a miss). Call [replenish]
     * once the screen is in place: every WebView shares one renderer, so a spare loading now would
     * slow down the screen being drawn.
     */
    suspend fun take(): Pair<ScreenWebView, Boolean> {
        spares.firstOrNull { it.state == ScreenWebView.State.Warm }?.let {
            spares.remove(it)
            it.claim()
            failures = 0
            return it to true
        }
        var spare = spares.removeFirstOrNull() ?: make()
        spare.awaitWarm()
        // Android may end the renderer again while the page of a screen that just lost its own is loading.
        if (spare.state != ScreenWebView.State.Warm && spare.failure == null) {
            spare.dispose()
            spare = make()
            spare.awaitWarm()
        }
        if (spare.state != ScreenWebView.State.Warm) {
            spare.dispose()
            throw BridgeException("webview_unavailable", spare.failure ?: "the web runtime did not start")
        }
        spare.claim()
        return spare to false
    }

    /** Takes back a WebView whose screen closed or hibernated. The only place screens let go of one. */
    fun release(webView: ScreenWebView, lastCalls: LastCalls? = null) {
        if (lastCalls == null || !webView.canFinish) return webView.dispose()
        finishing += webView
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            try { webView.finish(lastCalls) } finally { if (finishing.remove(webView)) webView.dispose() }
        }
    }

    /** Hosts a WebView while it draws a screen that is not on the stack yet, in its [size] there if that is known. */
    fun park(webView: ScreenWebView, size: Size? = null) = parking.host(webView.webView, size)

    /** Frees the spares under memory pressure. The next [take] or [replenish] brings them back. */
    fun drain() {
        spares.forEach(ScreenWebView::dispose)
        spares.clear()
    }

    fun close() {
        drain()
        val last = finishing.toList()
        finishing.clear()
        last.forEach(ScreenWebView::dispose)
    }

    fun replenish() {
        // The screen that needs a WebView says so.
        if (environment.webViewProblem() != null) return
        while (spares.size < capacity) spares += make()
    }

    private fun make(): ScreenWebView = ScreenWebView(activity, scope, environment, openExternal, pageUi, ::replace).also { park(it) }

    /** Backs off so a bundle that cannot start does not spin. */
    private fun replace(dead: ScreenWebView) {
        if (!spares.remove(dead)) return
        dead.dispose()
        failures++
        scope.launch {
            delay((100L shl minOf(failures, 7)).coerceAtMost(10_000))
            replenish()
        }
    }
}
