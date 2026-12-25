package com.example.mnwui.poc

import android.content.Context
import android.view.ViewGroup
import android.widget.FrameLayout
import kotlinx.coroutines.CoroutineScope

/**
 * Keeps [capacity] WebViews with the runtime evaluated. They live in [parking], a full-size layer
 * under the screen stack, so they lay out at screen size and keep producing frames.
 */
class SparePool(private val context: Context, private val scope: CoroutineScope, val parking: FrameLayout) {
    var capacity = 1
        set(value) { field = value; replenish() }
    private val spares = mutableListOf<PooledWebView>()

    val warmCount get() = spares.count { it.state == PooledWebView.State.WARM }

    /**
     * A warm spare if one is ready (a hit); otherwise one is created and awaited (a miss).
     * All WebViews in an app share one renderer process, so loading the next spare while the taken
     * one renders slows that render down. Pass `replenishNow = false` and call [replenish] once the
     * screen has been pushed.
     */
    suspend fun take(replenishNow: Boolean = true): Pair<PooledWebView, Boolean> {
        spares.firstOrNull { it.state == PooledWebView.State.WARM }?.let {
            spares.remove(it)
            if (replenishNow) replenish()
            return it to true
        }
        val spare = spares.firstOrNull { it.state == PooledWebView.State.LOADING } ?: make()
        spares.remove(spare)
        if (replenishNow) replenish()
        spare.waitUntilWarm()
        return spare to false
    }

    fun replenish() {
        spares.removeAll { it.state == PooledWebView.State.TERMINATED }
        while (spares.size < capacity) spares += make()
        while (spares.size > capacity) spares.removeAt(spares.lastIndex).dispose()
    }

    fun park(pooled: PooledWebView) {
        (pooled.webView.parent as? ViewGroup)?.removeView(pooled.webView)
        parking.addView(pooled.webView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }

    /** A pooled WebView outside the spare list (Memory Lab, warm-up measurement). */
    fun makeDetached(): PooledWebView = PooledWebView(context, scope).also { park(it) }

    private fun make(): PooledWebView = makeDetached().also { pooled ->
        pooled.onTerminate = { dead ->
            spares.remove(dead)
            dead.dispose()
            replenish()
        }
    }
}
