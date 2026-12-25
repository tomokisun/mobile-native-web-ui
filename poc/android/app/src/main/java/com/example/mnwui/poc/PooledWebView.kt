package com.example.mnwui.poc

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import org.json.JSONObject

interface ScreenCallHandler {
    suspend fun handleCall(module: String, method: String, params: JSONObject, from: PooledWebView): Any?
}

/** A WebView that has loaded the web runtime, plus its bridge and lifecycle timestamps. */
class PooledWebView(context: Context, scope: CoroutineScope) : Bridge.Delegate {
    enum class State { LOADING, WARM, RENDERED, TERMINATED }

    companion object {
        private var nextId = 0
    }

    val id = ++nextId
    val createdAt = Metrics.now()
    var state = State.LOADING
        private set
    private val bridge = Bridge(scope)
    private val warm = CompletableDeferred<Unit>()

    /** Receives web → native calls once the WebView is showing a screen. */
    var callHandler: ScreenCallHandler? = null
    /** Called when the renderer process dies (all WebViews in the app share it). */
    var onTerminate: ((PooledWebView) -> Unit)? = null

    val webView: WebView = WebViewFactory.make(context, bridge) { loader ->
        object : WebViewFactory.Client(loader) {
            override fun onPageFinished(view: WebView, url: String) {
                Metrics.mark("webview.didFinish", "wv" to id, "ms" to Metrics.now() - createdAt)
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                state = State.TERMINATED
                Metrics.mark("webview.terminated", "wv" to id, "crashed" to detail.didCrash())
                bridge.cancelAll()
                warm.complete(Unit)
                onTerminate?.invoke(this@PooledWebView) ?: dispose()
                return true
            }
        }
    }

    init {
        bridge.delegate = this
        Metrics.mark("webview.create", "wv" to id)
        webView.loadUrl(WebViewFactory.ENTRY)
    }

    suspend fun waitUntilWarm() = warm.await()

    /** Asks the runtime to draw [url]; returns when the first frame is presented. */
    suspend fun render(url: String, restored: JSONObject? = null): JSONObject {
        val params = JSONObject().put("url", url)
        restored?.let { params.put("state", it) }
        return bridge.call("screen", "render", params).also { state = State.RENDERED }
    }

    suspend fun captureState(): JSONObject? = runCatching { bridge.call("screen", "captureState") }.getOrNull()

    fun snapshot(): Bitmap? {
        if (webView.width == 0 || webView.height == 0) return null
        return Bitmap.createBitmap(webView.width, webView.height, Bitmap.Config.ARGB_8888).also { webView.draw(Canvas(it)) }
    }

    fun dispose() {
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.destroy()
        Metrics.mark("webview.dispose", "wv" to id)
    }

    override suspend fun onCall(module: String, method: String, params: JSONObject): Any? {
        val handler = callHandler ?: throw BridgeException("no_screen", "WebView is not attached to a screen")
        return handler.handleCall(module, method, params, this)
    }

    override fun onEvent(topic: String, payload: JSONObject) {
        when (topic) {
            "runtime.ready" -> {
                state = State.WARM
                Metrics.mark("webview.warm", "wv" to id, "ms" to Metrics.now() - createdAt)
                warm.complete(Unit)
            }
            "screen.ready" -> Metrics.mark("screen.ready.web", payload.toMap() + ("wv" to id))
            else -> Metrics.mark("event.$topic", payload.toMap())
        }
    }
}

fun JSONObject.toMap(): Map<String, Any?> = keys().asSequence().associateWith { opt(it) }
