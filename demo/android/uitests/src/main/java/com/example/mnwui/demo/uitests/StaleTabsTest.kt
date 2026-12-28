package com.example.mnwui.demo.uitests

import android.graphics.Rect
import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import java.util.concurrent.ConcurrentLinkedDeque
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

/** Temporary: counts how often the client takes the tabs for hidden after a screen closed with its keyboard. */
class StaleTabsTest : DemoTest() {
    private val events = ConcurrentLinkedDeque<String>()

    private fun say(text: String) = text.lines().forEach { Log.i("StaleTabs", "stale: $it") }

    @Test
    fun STALE_tabsAfterGoingBack() {
        launch()
        uiAutomation.setOnAccessibilityEventListener { event ->
            if (event.packageName?.toString() == APP || event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED) {
                events += "${SystemClock.uptimeMillis()} ${AccessibilityEvent.eventTypeToString(event.eventType)} ${event.contentChangeTypes} ${event.className} ${event.text}"
                while (events.size > 80) events.pollFirst()
            }
        }
        var stale = 0
        repeat(40) { round ->
            openItem("トートバッグ 1")
            val memo = device.wait(Until.findObject(By.clazz("android.widget.EditText")), 10_000)
            assertNotNull("no memo", memo)
            memo.click()
            eventually("keyboard did not open") { keyboardShown() }
            tapUp()
            val tapped = SystemClock.uptimeMillis()
            expectTitle("商品")
            awaitKeyboardClosed()
            if (native("ラボ", 4_000) == null) {
                stale++
                say("round $round, tapped at $tapped, now ${SystemClock.uptimeMillis()}")
                say(compareNodes())
                say(events.joinToString("\n"))
            }
        }
        say("stale tabs in $stale of 40 rounds")
        assertEquals("stale tabs", 0, stale)
    }

    /** Whether the tabs count as hidden just as long as the window of the keyboard is there. */
    @Test
    fun STALE_windowOfTheKeyboard() {
        launch()
        repeat(12) { round ->
            openItem("トートバッグ 1")
            val memo = device.wait(Until.findObject(By.clazz("android.widget.EditText")), 10_000)
            assertNotNull("no memo", memo)
            memo.click()
            eventually("keyboard did not open") { keyboardShown() }
            tapUp()
            val tapped = SystemClock.uptimeMillis()
            var last = ""
            while (SystemClock.uptimeMillis() - tapped < 4_000) {
                uiAutomation.clearCache()
                fun keyboard() = uiAutomation.windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
                    ?.let { Rect().also(it::getBoundsInScreen).toShortString() } ?: "gone"
                val before = keyboard()
                val tabs = uiAutomation.rootInActiveWindow?.findAccessibilityNodeInfosByText("ラボ").orEmpty()
                    .joinToString { "${Rect().also(it::getBoundsInScreen).toShortString()} ${if (it.isVisibleToUser) "visible" else "hidden"}" }.ifEmpty { "absent" }
                val now = "keyboard $before then ${keyboard()}, tab $tabs"
                if (now != last) say("round $round +${SystemClock.uptimeMillis() - tapped} $now")
                last = now
                Thread.sleep(20)
            }
        }
    }
}
