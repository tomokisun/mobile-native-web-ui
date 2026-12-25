package com.example.mnwui.poc

import android.view.View
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import kotlin.coroutines.resume

/**
 * Owns the native stack. Pushes only after the next screen reports ready (or the timeout fires),
 * and keeps WebViews alive only for the top screen and the one below it (the live window).
 */
class ShellNavigator(
    activity: ComponentActivity,
    val scope: CoroutineScope,
    val pool: SparePool,
    private val container: FrameLayout,
) : ScreenCallHandler {
    /** Push without waiting longer than this for `ready` (docs/architecture.md: 150ms). */
    var readyTimeoutMs = 150L
    /** Number of screens from the top that keep a live WebView. */
    var liveWindow = 2

    val stack = mutableListOf<Screen>()
    private var pushing = false
    private val context = activity

    private val back = object : OnBackPressedCallback(false) {
        override fun handleOnBackProgressed(backEvent: BackEventCompat) {
            val width = container.width.toFloat()
            stack.last().translationX = backEvent.progress * width
            stack.getOrNull(stack.size - 2)?.translationX = (backEvent.progress - 1) * width * PARALLAX
        }

        override fun handleOnBackCancelled() {
            stack.last().animate().translationX(0f).start()
            stack.getOrNull(stack.size - 2)?.animate()?.translationX(-container.width * PARALLAX)?.start()
        }

        override fun handleOnBackPressed() {
            scope.launch { pop(animated = true) }
        }
    }

    init {
        activity.onBackPressedDispatcher.addCallback(activity, back)
    }

    fun start(rootUrl: String, onReady: suspend () -> Unit = {}) {
        pool.replenish()
        scope.launch {
            val started = Metrics.now()
            val (pooled, hit) = pool.take()
            val screen = Screen(context, rootUrl, this@ShellNavigator)
            pooled.callHandler = this@ShellNavigator
            runCatching { pooled.render(rootUrl) }
            screen.attach(pooled, rendered = true)
            container.addView(screen)
            stack += screen
            onStackChanged()
            Metrics.mark("launch.firstReady", "hit" to hit, "ms" to Metrics.now() - started)
            onReady()
        }
    }

    suspend fun push(url: String, tappedAt: Double?) {
        if (pushing) return // Ignore taps that arrive while a push is being prepared.
        pushing = true
        try {
            val received = Metrics.now()
            val (pooled, hit) = pool.take(replenishNow = false)
            val screen = Screen(context, url, this)
            pooled.callHandler = this
            pool.park(pooled)
            val covered = stack.lastOrNull()

            // Race `ready` against the timeout; whichever comes first starts the push.
            val render = scope.async { pooled.render(url) }
            val readyResult = withTimeoutOrNull(readyTimeoutMs) { runCatching { render.await() }.getOrNull() }
            val via = if (readyResult != null) "ready" else "timeout"

            screen.attach(pooled, rendered = readyResult != null)
            val pushAt = Metrics.now()
            animatePush(screen)
            // Deferred until the push is under way: the snapshot draws on the main thread and the next
            // spare loads on the shared renderer, and either would delay the render above.
            covered?.captureBeforeCovered()
            pool.replenish()

            Metrics.mark(
                "push",
                "url" to url, "wv" to pooled.id, "spareHit" to hit, "via" to via,
                "tapToNative" to (tappedAt?.let { received - it } ?: -1),
                "tapToPush" to (tappedAt?.let { pushAt - it } ?: -1),
                "nativeToPush" to pushAt - received,
                "frameVia" to (readyResult?.optString("frameVia") ?: "-"),
            )

            if (readyResult == null) {
                runCatching { render.await() }
                screen.markReady()
                Metrics.mark("push.lateReady", "url" to url, "ms" to Metrics.now() - received)
            }
        } finally {
            pushing = false
        }
    }

    suspend fun pop(animated: Boolean) {
        if (stack.size < 2) return
        val top = stack.removeAt(stack.lastIndex)
        val below = stack.last()
        below.visibility = View.VISIBLE
        if (animated) {
            awaitAnimation(top) { it.translationX(container.width.toFloat()) }
            below.animate().translationX(0f).setDuration(DURATION).start()
        } else {
            below.translationX = 0f
        }
        container.removeView(top)
        top.destroy()
        onStackChanged()
    }

    fun popToRoot() {
        while (stack.size > 1) {
            val top = stack.removeAt(stack.lastIndex)
            container.removeView(top)
            top.destroy()
        }
        stack.first().apply { translationX = 0f; visibility = View.VISIBLE }
        onStackChanged()
    }

    private suspend fun animatePush(screen: Screen) {
        val width = container.width.toFloat()
        val below = stack.lastOrNull()
        screen.translationX = width
        container.addView(screen)
        stack += screen
        below?.animate()?.translationX(-width * PARALLAX)?.setDuration(DURATION)?.start()
        awaitAnimation(screen) { it.translationX(0f) }
        onStackChanged()
    }

    /** Applies the live window: top [liveWindow] screens keep WebViews, deeper ones hibernate. */
    private fun onStackChanged() {
        val boundary = maxOf(0, stack.size - liveWindow)
        stack.forEachIndexed { index, screen ->
            // Only the top two are ever visible (the one below shows during back gestures).
            screen.visibility = if (index >= stack.size - 2) View.VISIBLE else View.GONE
            if (index < boundary) scope.launch { screen.hibernate() }
            else if (!screen.isLive) scope.launch { screen.restore() }
        }
        back.isEnabled = stack.size > 1
        Metrics.mark("stack", "depth" to stack.size, "live" to stack.count { it.isLive }, "spares" to pool.warmCount)
    }

    override suspend fun handleCall(module: String, method: String, params: JSONObject, from: PooledWebView): Any? =
        when ("$module.$method") {
            "navigation.push" -> {
                val url = params.optString("url").ifEmpty { throw BridgeException("bad_params", "url") }
                val tappedAt = if (params.has("tappedAt")) params.optDouble("tappedAt") else null
                push(url, tappedAt)
                null
            }
            else -> throw BridgeException("not_found", "$module.$method")
        }

    private suspend fun awaitAnimation(view: View, configure: (android.view.ViewPropertyAnimator) -> android.view.ViewPropertyAnimator) =
        suspendCancellableCoroutine { continuation ->
            configure(view.animate()).setDuration(DURATION).setInterpolator(DecelerateInterpolator(1.5f))
                .withEndAction { if (continuation.isActive) continuation.resume(Unit) }
                .start()
        }

    private companion object {
        const val DURATION = 300L
        const val PARALLAX = 0.25f
    }
}
