package dev.mnwui.shell

import android.os.Build
import dev.mnwui.core.RouteTable
import dev.mnwui.core.translated
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Tells the dev server about the stacks and the metrics, for its developer page. Release builds of
 * the app never load a dev server, so they never make one.
 */
internal class DevConnection(server: String, private val shell: Shell) {
    private val url = URL("${server.trimEnd('/')}/__mnwui/dev/shell")
    private var metrics = JSONArray()
    private var sending: Job? = null

    init {
        shell.environment.onManifest = { shell.routes = RouteTable(it.translated(shell.language?.locale).routes) }
        shell.metrics.observer = ::add
    }

    private fun add(metric: ShellMetric) {
        // Some are measured on the threads of the WebView.
        shell.scope.launch {
            if (metric.name == "webview.warm") drawFailedScreen()
            metrics.put(JSONObject().put("name", metric.name).put("at", metric.at).put("fields", JSONObject(metric.fields)))
            if (sending == null) sending = launch { send() }
        }
    }

    private suspend fun send() {
        delay(100)
        sending = null
        val status = shell.status
        val screens = status.screens.map {
            JSONObject()
                .put("id", it.id).put("url", it.url).put("phase", it.phase.name.lowercase())
                .put("presentation", it.presentation.wire).put("isVisible", it.isVisible)
        }
        val body = JSONObject()
            .put("device", JSONObject().put("platform", "android").put("osVersion", Build.VERSION.RELEASE).put("model", Build.MODEL))
            .put(
                "status",
                JSONObject().put("screens", JSONArray(screens)).put("liveWebViews", status.liveWebViews)
                    .put("spareWebViews", status.spareWebViews).put("warmSpareWebViews", status.warmSpareWebViews),
            )
            .put("metrics", metrics)
            .toString()
        metrics = JSONArray()
        // The page of the dev server is a convenience, so nothing waits or retries when it is away.
        shell.scope.launch(Dispatchers.IO) { runCatching { post(body) } }
    }

    private fun post(body: String) {
        val connection = url.openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 3_000
            connection.readTimeout = 3_000
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.outputStream.use { it.write(body.toByteArray()) }
            connection.responseCode
        } finally {
            connection.disconnect()
        }
    }

    /** The dev server is there again. */
    private fun drawFailedScreen() {
        shell.scope.launch {
            // Not at once: a page that keeps failing would keep loading.
            delay(500)
            (shell.topStack.top as? WebScreen)?.takeIf { it.phase == ScreenPhase.Failed }?.load()
        }
    }
}
