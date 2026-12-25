package com.example.mnwui.poc

import android.content.Context
import android.graphics.Bitmap
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ProgressBar
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * One route on the native stack. Holds a live WebView while inside the live window,
 * otherwise a snapshot and the route state needed to restore it.
 */
class Screen(context: Context, val url: String, private val navigator: ShellNavigator) : FrameLayout(context) {
    var live: PooledWebView? = null
        private set
    private var savedState: JSONObject? = null
    private var pendingSnapshot: Bitmap? = null
    private var restoring = false
    private val snapshotView = ImageView(context).apply { scaleType = ImageView.ScaleType.FIT_START }
    private val skeleton = ProgressBar(context).apply { visibility = View.GONE }

    val isLive get() = live != null

    init {
        val background = TypedValue()
        context.theme.resolveAttribute(android.R.attr.colorBackground, background, true)
        setBackgroundColor(background.data)
        addView(snapshotView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addView(skeleton, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER))
    }

    /** `rendered = false` means the push happened on timeout: a skeleton covers the WebView until [markReady]. */
    fun attach(pooled: PooledWebView, rendered: Boolean) {
        live = pooled
        pooled.callHandler = navigator
        pooled.onTerminate = { navigator.scope.launch { recover() } }
        (pooled.webView.parent as? ViewGroup)?.removeView(pooled.webView)
        addView(pooled.webView, 1, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        if (rendered) markReady() else {
            skeleton.visibility = View.VISIBLE
            pooled.webView.alpha = 0f
        }
    }

    fun markReady() {
        skeleton.visibility = View.GONE
        live?.webView?.alpha = 1f
        snapshotView.setImageBitmap(null)
    }

    /** Called while still on screen, just before another screen covers it. */
    suspend fun captureBeforeCovered() {
        val pooled = live ?: return
        pendingSnapshot = pooled.snapshot()
        savedState = pooled.captureState() ?: savedState
    }

    /** Leaves the live window: keep the snapshot and route state, release the WebView. */
    suspend fun hibernate() {
        val pooled = live ?: return
        if (restoring) return
        savedState = pooled.captureState() ?: savedState
        snapshotView.setImageBitmap(pendingSnapshot ?: pooled.snapshot())
        pendingSnapshot = null
        live = null
        pooled.dispose()
        Metrics.mark("screen.hibernate", "url" to url, "wv" to pooled.id)
    }

    /** Re-enters the live window: render the saved state into a spare, then swap it in. */
    suspend fun restore() {
        if (live != null || restoring) return
        restoring = true
        try {
            val started = Metrics.now()
            val (pooled, hit) = navigator.pool.take()
            pooled.callHandler = navigator
            navigator.pool.park(pooled)
            try {
                pooled.render(url, savedState)
                attach(pooled, rendered = true)
                Metrics.mark("screen.restore", "url" to url, "wv" to pooled.id, "hit" to hit, "ms" to Metrics.now() - started)
            } catch (e: Exception) {
                pooled.dispose()
                Metrics.mark("screen.restore.failed", "url" to url, "error" to e.toString())
            }
        } finally {
            restoring = false
        }
    }

    /** The renderer died while this screen was live: rebuild from the last saved state. */
    suspend fun recover() {
        live?.let { live = null; it.dispose() }
        Metrics.mark("screen.recover", "url" to url)
        restore()
    }

    /** Releases everything when the screen is popped. */
    fun destroy() {
        live?.dispose()
        live = null
    }
}
