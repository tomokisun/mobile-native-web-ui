package com.example.mnwui.demo.uitests

import android.os.SystemClock
import android.util.Log
import org.junit.Assert.assertEquals
import org.junit.Test

/** Temporary: what the client sees in the first minutes of an emulator. */
class ColdStartTest : DemoTest() {
    private fun say(text: String) = text.lines().forEach { Log.i("ColdStart", "cold: ${SystemClock.uptimeMillis()} $it") }

    private fun look(): Boolean {
        val from = SystemClock.uptimeMillis()
        val active = uiAutomation.rootInActiveWindow
        val between = SystemClock.uptimeMillis()
        val windows = uiAutomation.windows.map { window ->
            val before = SystemClock.uptimeMillis()
            val root = window.root
            "${window.type}/${window.title}${if (window.isActive) " active" else ""}${if (window.isFocused) " focused" else ""} root ${root?.packageName} in ${SystemClock.uptimeMillis() - before}"
        }
        say("active ${active?.packageName} in ${between - from}, windows: $windows")
        return active?.packageName == APP
    }

    @Test
    fun COLD_start() {
        look()
        say("launching")
        val problem = runCatching { launch() }.exceptionOrNull()?.message
        say("launched: ${problem ?: "ok"}")
        val from = SystemClock.uptimeMillis()
        while (!look() && SystemClock.uptimeMillis() - from < 90_000) Thread.sleep(1_000)
        say("seen after ${SystemClock.uptimeMillis() - from}")
        assertEquals(null, problem)
    }
}
