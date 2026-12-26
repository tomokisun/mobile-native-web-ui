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
        // Screens are listed tab by tab, so the visible stack starts at the closest root before the visible screen.
        val upToVisible = status.screens.take(status.screens.indexOfLast { it.isVisible } + 1).map { it.url }
        return JSONObject()
            .put("url", status.visibleUrl ?: "")
            .put("depth", upToVisible.size - upToVisible.indexOfLast { it in TAB_ROOTS })
            .put("live", status.liveWebViews)
            .put("spares", status.warmSpareWebViews)
            .put("hibernated", status.hibernatedScreens)
            .put("bundle", status.bundleVersion)
            .toString()
    }

    private companion object {
        val TAB_ROOTS = setOf("/", "/lab", "/account")
    }
}
