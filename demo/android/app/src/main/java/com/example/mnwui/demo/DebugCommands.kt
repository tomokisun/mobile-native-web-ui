package com.example.mnwui.demo

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import dev.mnwui.shell.Shell
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine
import org.json.JSONObject

/** What the UI tests can ask of the running app. */
class DebugCommands(private val shell: Shell) {
    suspend fun run(command: String): String? {
        when (command) {
            "state" -> return state()
            "focused" -> return shell.activity.hasWindowFocus().toString()
            // Every WebView of an Android app shares one renderer, so this also ends the hidden ones.
            "kill-renderer" -> shell.debug?.killVisibleWebView()
            "touches" -> return webViews(shell.activity.window.decorView).filter { it.isShown }.map { touches(it) }.joinToString("\n")
            "memory-warning" -> shell.debug?.simulateMemoryWarning()
            "check-updates" -> return runCatching { shell.checkForUpdates().name }.getOrDefault("error")
            else -> return null
        }
        return "ok"
    }

    /** What a page got of a finger. */
    private suspend fun touches(page: WebView): String = suspendCoroutine { continuation ->
        page.evaluateJavascript("window.demoTouches?.join(' ')") { continuation.resume(it) }
    }

    private fun webViews(view: View): List<WebView> = when (view) {
        is WebView -> listOf(view)
        is ViewGroup -> (0 until view.childCount).flatMap { webViews(view.getChildAt(it)) }
        else -> emptyList()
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
