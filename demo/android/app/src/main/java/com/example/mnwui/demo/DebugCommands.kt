package com.example.mnwui.demo

import dev.mnwui.shell.Shell
import org.json.JSONObject

/** What the UI tests can ask of the running app. */
class DebugCommands(private val shell: Shell) {
    suspend fun run(command: String): String? {
        when (command) {
            "state" -> return state()
            // Every WebView of an Android app shares one renderer, so this also ends the hidden ones.
            "kill-renderer" -> shell.debug?.killVisibleWebView()
            "memory-warning" -> shell.debug?.simulateMemoryWarning()
            "check-updates" -> return runCatching { shell.checkForUpdates().name }.getOrDefault("error")
            else -> return null
        }
        return "ok"
    }

    private fun state(): String {
        val status = shell.status
        return JSONObject()
            .put("url", status.visibleUrl ?: "")
            .put("screens", status.screens.size)
            .put("live", status.liveWebViews)
            .put("spares", status.warmSpareWebViews)
            .put("hibernated", status.hibernatedScreens)
            .put("bundle", status.bundleVersion)
            .toString()
    }
}
