package dev.mnwui.web

import android.net.Uri
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.NativeEvent
import dev.mnwui.contract.WebCaller
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import org.json.JSONException
import org.json.JSONObject

/** Carries envelopes (docs/architecture.md ブリッジ設計) between one WebView and the shell. */
internal class Bridge(private val scope: CoroutineScope) : WebViewCompat.WebMessageListener, WebCaller {
    interface Delegate {
        suspend fun onCall(method: String, params: JSONObject): JSONObject?
        fun onEvent(topic: String, payload: JSONObject)
    }

    companion object {
        const val OBJECT_NAME = "mnwuiBridge"
    }

    var delegate: Delegate? = null
    private var port: JavaScriptReplyProxy? = null
    private val pending = HashMap<String, CompletableDeferred<JSONObject>>()
    private var sequence = 0
    private var closed = false

    // The WebView only delivers messages from the origins this listener was added for.
    override fun onPostMessage(view: WebView, message: WebMessageCompat, sourceOrigin: Uri, isMainFrame: Boolean, replyProxy: JavaScriptReplyProxy) {
        if (!isMainFrame || closed) return
        port = replyProxy
        val envelope = try {
            JSONObject(message.data ?: return)
        } catch (_: JSONException) {
            return
        }
        when (envelope.optString("kind")) {
            "event" -> delegate?.onEvent(envelope.optString("topic"), envelope.optJSONObject("payload") ?: JSONObject())
            "result" -> pending.remove(envelope.optString("id"))?.complete(envelope)
            "call" -> scope.launch {
                android.util.Log.i("LOSTTAP", "call ${message.data?.take(160)}")
                val reply = answer(envelope)
                android.util.Log.i("LOSTTAP", "reply ${reply.toString().take(160)}")
                if (!closed) replyProxy.postMessage(reply.toString())
            }
        }
    }

    private suspend fun answer(envelope: JSONObject): JSONObject {
        val reply = JSONObject().put("v", 1).put("kind", "result").put("id", envelope.optString("id"))
        return try {
            val method = "${envelope.optString("module")}.${envelope.optString("method")}"
            val target = delegate ?: throw BridgeException("terminated", "the WebView is gone")
            val value = target.onCall(method, envelope.optJSONObject("params") ?: JSONObject())
            reply.put("ok", true).put("value", value ?: JSONObject.NULL)
        } catch (error: Exception) {
            // The app's own code may cancel or time out its work. The web waits for an answer then too.
            currentCoroutineContext().ensureActive()
            val code = (error as? BridgeException)?.code ?: "native_error"
            reply.put("ok", false).put("error", JSONObject().put("code", code).put("message", error.message ?: error.toString()))
        }
    }

    override suspend fun call(module: String, method: String, params: JSONObject): JSONObject {
        val port = port
        if (port == null || closed) throw BridgeException("terminated", "the WebView is gone")
        val id = "n${++sequence}"
        val result = CompletableDeferred<JSONObject>()
        pending[id] = result
        port.postMessage(
            JSONObject().put("v", 1).put("kind", "call").put("id", id).put("module", module).put("method", method).put("params", params).toString(),
        )
        val envelope = result.await()
        if (!envelope.optBoolean("ok")) {
            val error = envelope.optJSONObject("error") ?: JSONObject()
            throw BridgeException(error.optString("code", "error"), error.optString("message"))
        }
        return envelope.optJSONObject("value") ?: JSONObject()
    }

    fun send(event: NativeEvent) {
        if (closed) return
        port?.postMessage(JSONObject().put("v", 1).put("kind", "event").put("topic", event.topic).put("payload", event.payload).toString())
    }

    fun close() {
        closed = true
        delegate = null
        pending.values.forEach { it.completeExceptionally(BridgeException("terminated", "the WebView is gone")) }
        pending.clear()
    }
}
