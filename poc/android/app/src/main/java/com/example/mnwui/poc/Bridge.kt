package com.example.mnwui.poc

import android.net.Uri
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.json.JSONObject

class BridgeException(val code: String, message: String) : Exception(message)

/**
 * Envelope RPC over WebViewCompat.addWebMessageListener (docs/architecture.md ブリッジ設計).
 * The page talks to `window.mnwuiBridge`; native replies through the JavaScriptReplyProxy
 * captured from the first message (the runtime's `runtime.ready`).
 */
class Bridge(private val scope: CoroutineScope) : WebViewCompat.WebMessageListener {
    interface Delegate {
        suspend fun onCall(module: String, method: String, params: JSONObject): Any?
        fun onEvent(topic: String, payload: JSONObject)
    }

    companion object {
        const val OBJECT_NAME = "mnwuiBridge"
    }

    var delegate: Delegate? = null
    private var proxy: JavaScriptReplyProxy? = null
    private val pending = HashMap<String, CompletableDeferred<JSONObject>>()
    private var seq = 0

    override fun onPostMessage(
        view: WebView,
        message: WebMessageCompat,
        sourceOrigin: Uri,
        isMainFrame: Boolean,
        replyProxy: JavaScriptReplyProxy,
    ) {
        if (!isMainFrame) return
        proxy = replyProxy
        val envelope = runCatching { JSONObject(message.data ?: return) }.getOrNull() ?: return
        when (envelope.optString("kind")) {
            "event" -> delegate?.onEvent(envelope.optString("topic"), envelope.optJSONObject("payload") ?: JSONObject())
            "result" -> pending.remove(envelope.optString("id"))?.complete(envelope)
            "call" -> scope.launch {
                val id = envelope.optString("id")
                val reply = JSONObject().put("v", 1).put("kind", "result").put("id", id)
                try {
                    val value = delegate?.onCall(
                        envelope.optString("module"),
                        envelope.optString("method"),
                        envelope.optJSONObject("params") ?: JSONObject(),
                    )
                    reply.put("ok", true).put("value", value ?: JSONObject.NULL)
                } catch (e: Exception) {
                    reply.put("ok", false).put("error", JSONObject().put("code", "native_error").put("message", e.toString()))
                }
                replyProxy.postMessage(reply.toString())
            }
        }
    }

    /** Native → web call to a handler registered with `handle()` in the runtime. */
    suspend fun call(module: String, method: String, params: JSONObject = JSONObject()): JSONObject {
        val port = proxy ?: throw BridgeException("not_connected", "runtime has not posted yet")
        val id = "n${++seq}"
        val deferred = CompletableDeferred<JSONObject>()
        pending[id] = deferred
        val envelope = JSONObject().put("v", 1).put("kind", "call").put("id", id)
            .put("module", module).put("method", method).put("params", params)
        port.postMessage(envelope.toString())
        val result = deferred.await()
        if (!result.optBoolean("ok")) {
            val error = result.optJSONObject("error") ?: JSONObject()
            throw BridgeException(error.optString("code"), error.optString("message"))
        }
        return result.optJSONObject("value") ?: JSONObject()
    }

    /** Fails outstanding calls when the renderer dies. */
    fun cancelAll() {
        pending.values.forEach { it.completeExceptionally(BridgeException("terminated", "renderer gone")) }
        pending.clear()
    }
}
