package dev.mnwui.web

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.WebEvent
import dev.mnwui.contract.WebScreenModuleCalls
import dev.mnwui.shell.MetricSource
import dev.mnwui.shell.Metrics
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

/** Where a WebView that shows a screen sends its calls and events. */
internal interface ScreenWebViewOwner : MetricSource {
    suspend fun onCall(method: String, params: JSONObject): JSONObject?
    fun onEvent(event: WebEvent)
    /** A plain link in the page to a route. */
    fun onLink(route: String)
    fun onTerminated()
}

/** A WebView with the web runtime loaded. It shows at most one screen in its life. */
internal class ScreenWebView(
    activity: Context,
    scope: CoroutineScope,
    private val environment: WebEnvironment,
    private val openExternal: (Uri) -> Unit,
    pageUi: WebChromeClient,
    private var onSpareTerminated: ((ScreenWebView) -> Unit)?,
) : Bridge.Delegate {
    enum class State { Loading, Warm, Claimed, Terminated }

    companion object {
        private var nextId = 0
        private val VARIANT = Runtime.getRuntime().exec(arrayOf("getprop", "debug.mnwui.touch")).inputStream.reader().readText().trim()
        /**
         * The new child goes before the last one, so that `:first-child` and `:last-child` styles stay.
         * `VirtualRows` knows it by the attribute, and does not take it for a row.
         */
        private const val TOUCH_PARENTS = """(() => {
            const root = document.getElementById('root');
            const variant = 'VARIANT';
            if (variant === 'none') return;
            if (variant === 'steps') {
                if (window.mnwuiTouching) return;
                window.mnwuiTouching = true;
                const left = [root, ...root.querySelectorAll('*:not(svg, svg *, select, select *):has(> *)')].slice(0, 1000);
                const step = () => {
                    const children = left.splice(0, 3).filter((parent) => parent.isConnected).map((parent) => {
                        const child = document.createElement('span');
                        child.dataset.mnwuiPassing = '';
                        child.textContent = '.';
                        child.style.cssText = 'position:absolute;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
                        parent.insertBefore(child, parent.lastElementChild);
                        return child;
                    });
                    setTimeout(() => {
                        children.forEach((child) => child.remove());
                        if (left.length) setTimeout(step, 50);
                        else window.mnwuiTouching = false;
                    }, 50);
                };
                step();
                return;
            }
            if (variant === 'apart') {
                const before = root.getAttribute('role');
                root.setAttribute('role', before === 'main' ? 'region' : 'main');
                setTimeout(() => {
                    if (before === null) root.removeAttribute('role');
                    else root.setAttribute('role', before);
                }, 150);
                setTimeout(() => {
                    const added = [root, ...root.querySelectorAll('*:not(svg, svg *, select, select *):has(> *)')].slice(0, 1000).map((parent) => {
                        const child = document.createElement('span');
                        child.dataset.mnwuiPassing = '';
                        child.textContent = '.';
                        child.style.cssText = 'position:absolute;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
                        parent.insertBefore(child, parent.lastElementChild);
                        return child;
                    });
                    setTimeout(() => added.forEach((child) => child.remove()), 150);
                }, 400);
                return;
            }
            const parents = variant === 'role' ? [root] : [root, ...root.querySelectorAll('*:not(svg, svg *, select, select *):has(> *)')].slice(0, 1000);
            const children = parents.map((parent) => {
                const child = document.createElement('span');
                child.dataset.mnwuiPassing = '';
                child.textContent = '.';
                child.style.cssText = 'position:absolute;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
                parent.insertBefore(child, parent.lastElementChild);
                return child;
            });
            // A new role makes Chromium look again at everything below: WebView 113 did not even look at the
            // children, and in 129 a section deeper down stayed empty.
            const role = root.getAttribute('role');
            if (variant !== 'loop') root.setAttribute('role', role === 'main' ? 'region' : 'main');
            setTimeout(() => {
                children.forEach((child) => child.remove());
                if (role === null) root.removeAttribute('role');
                else root.setAttribute('role', role);
            }, 150);
        })()"""
    }

    val id = ++nextId
    var state = State.Loading
        private set
    var owner: ScreenWebViewOwner? = null
    val bridge = Bridge(scope)
    val calls = WebScreenModuleCalls(bridge)
    private val createdAt = Metrics.now()
    private var warm = CompletableDeferred<Unit>()
    private var startedPages = 0
    private var readyPages = 0
    /** Why the page did not load. */
    var failure: String? = null
        private set

    val webView = environment.makeWebView(activity, bridge)
    private var isRead = false
    private var isDrawn = false

    init {
        bridge.delegate = this
        webView.webViewClient = Client()
        webView.webChromeClient = pageUi
        webView.onRead = {
            if (!isRead) {
                isRead = true
                if (isDrawn) rebuildAccessibilityTree()
            }
        }
        webView.loadUrl(environment.entry)
        if (environment.isDevServer) webView.postDelayed(::checkDevServer, 30_000)
    }

    /** A dev server can answer with a page that is not the app, and that would never report ready. */
    private fun checkDevServer() {
        if (state != State.Loading) return
        failure = "${environment.entry} did not start the app"
        terminated()
    }

    /** Hands the WebView to a screen. */
    fun claim() {
        check(state == State.Warm)
        state = State.Claimed
        onSpareTerminated = null
    }

    /** Returns once the runtime is evaluated, or once the renderer has died. */
    suspend fun awaitWarm() {
        while (state == State.Loading) warm.await()
    }

    fun snapshot(): Bitmap? {
        if (webView.width == 0 || webView.height == 0) return null
        return Bitmap.createBitmap(webView.width, webView.height, Bitmap.Config.ARGB_8888).also { bitmap ->
            val canvas = Canvas(bitmap)
            canvas.translate(-webView.scrollX.toFloat(), -webView.scrollY.toFloat())
            webView.draw(canvas)
        }
    }

    /** The page shows its screen now. */
    fun drawn() {
        isDrawn = true
        if (isRead) rebuildAccessibilityTree()
    }

    /**
     * Chromium remembers the children of a node once it was read, until it reports a change of
     * that node. Now and then it reads a node before its children are there and drops the report,
     * so TalkBack finds nothing in it: mostly `#root`, but also a list further down. A child that comes and goes makes it report again. The
     * later times are for a tree that was not complete before: once in many runs two were too few.
     */
    private fun rebuildAccessibilityTree() {
        for (delay in listOf(500L, 2_500L, 6_000L)) webView.postDelayed({ if (state == State.Claimed) webView.evaluateJavascript(TOUCH_PARENTS.replace("VARIANT", VARIANT), null) }, delay)
    }

    /** Room above the content, in CSS pixels. Returns once the page has it, or has died. */
    suspend fun setTopInset(inset: Float) {
        val done = CompletableDeferred<Unit>()
        webView.evaluateJavascript("document.documentElement.style.setProperty('--mnwui-top-inset', '${inset}px')") { done.complete(Unit) }
        withTimeoutOrNull(500) { done.await() }
    }

    fun dispose() {
        state = State.Terminated
        owner = null
        onSpareTerminated = null
        warm.complete(Unit)
        bridge.close()
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.destroy()
    }

    private fun terminated() {
        if (state == State.Terminated) return
        state = State.Terminated
        environment.metrics.mark("webview.terminated", "wv" to id, source = owner)
        warm.complete(Unit)
        owner?.onTerminated() ?: onSpareTerminated?.invoke(this)
    }

    override suspend fun onCall(method: String, params: JSONObject): JSONObject? {
        val owner = owner ?: throw BridgeException("no_screen", "the WebView is not showing a screen")
        return owner.onCall(method, params)
    }

    override fun onEvent(topic: String, payload: JSONObject) {
        val event = runCatching { WebEvent.fromJson(topic, payload) }.getOrNull() ?: return
        when (event) {
            is WebEvent.RuntimeReady -> {
                // The page reloaded itself, as the dev server asks it to. The screen on it is gone.
                if (state == State.Claimed) {
                    // Not from inside a callback of the WebView this destroys.
                    webView.post(::terminated)
                    return
                }
                readyPages = maxOf(readyPages + 1, startedPages)
                state = State.Warm
                environment.metrics.mark("webview.warm", "wv" to id, "ms" to Metrics.now() - createdAt)
                warm.complete(Unit)
            }
            is WebEvent.DevManifest -> environment.onManifest?.invoke(event.value)
            is WebEvent.AppMark -> environment.metrics.mark(event.value.name, "wv" to id, "data" to event.value.data, source = owner, at = event.value.at)
            is WebEvent.RuntimeError ->
                environment.metrics.mark(
                    "runtime.error", "wv" to id, "error" to (event.value.name ?: "Error"), "message" to event.value.message, "stack" to event.value.stack,
                    source = owner,
                )
            else -> owner?.onEvent(event)
        }
    }

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = environment.intercept(request)

        /** The runtime page is the only document. Links to a route open like any screen; the rest opens outside. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (!request.isForMainFrame) return false
            if (!url.toString().startsWith(environment.entry)) {
                // Nothing to tell the page when no app opens it.
                runCatching { openExternal(url) }
                return true
            }
            val staysHere = url.toString().substringBefore('#') == view.url?.substringBefore('#')
            if (state == State.Loading || staysHere) return false
            // A form nobody handles submits to the address of the page.
            if (url.path != "/") owner?.onLink(listOfNotNull(url.encodedPath, url.encodedQuery).joinToString("?"))
            return true
        }

        /** A spare that reloads itself cannot take a screen until it is through. */
        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            startedPages++
            // On a busy phone a page is ready before Android gets to say that it started.
            if (state != State.Warm || startedPages <= readyPages) return
            state = State.Loading
            warm = CompletableDeferred()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            environment.metrics.mark("webview.loadFailed", "wv" to id, "message" to error.description.toString(), source = owner)
            failure = "${request.url}: ${error.description}"
            terminated()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            terminated()
            return true
        }
    }
}
