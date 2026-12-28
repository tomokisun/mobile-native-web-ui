package com.example.mnwui.demo.uitests

import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import org.junit.Test

/** Temporary: what a reader hears of a button that is on or off. */
class ToggleTest : DemoTest() {
    private fun say(text: String) = Log.i("Toggle", "toggle: $text")

    private fun all(node: AccessibilityNodeInfo?, into: MutableList<AccessibilityNodeInfo> = mutableListOf()): List<AccessibilityNodeInfo> {
        node ?: return into
        into += node
        for (index in 0 until node.childCount) all(node.getChild(index), into)
        return into
    }

    private fun describe(label: String): String {
        uiAutomation.clearCache()
        return all(uiAutomation.rootInActiveWindow).filter { (it.text ?: it.contentDescription)?.toString() == label }
            .joinToString { "${it.className?.toString()?.substringAfterLast('.')} checkable ${it.isCheckable} checked ${it.isChecked} state ${it.stateDescription}" }
    }

    private fun follow(label: String, act: () -> Unit) {
        say("$label before: ${describe(label)}")
        act()
        val from = SystemClock.uptimeMillis()
        var last = ""
        while (SystemClock.uptimeMillis() - from < 5_000) {
            val now = describe(label)
            if (now != last) say("$label +${SystemClock.uptimeMillis() - from}: $now")
            last = now
            Thread.sleep(200)
        }
    }

    /** As a screen reader gets them. */
    @Test
    fun TOG_states() = ScreenReader.use(device) { reader ->
        fun states(label: String) = all(reader.rootInActiveWindow).filter { (it.text ?: it.contentDescription)?.toString() == label }
            .joinToString { "${it.className?.toString()?.substringAfterLast('.')} checkable ${it.isCheckable} checked ${it.isChecked} state ${it.stateDescription}" }
        launch()
        openItem("トートバッグ 1")
        for (round in 1..2) for (label in listOf("お気に入り", "plain")) {
            say("$label before: ${states(label)}")
            tap(label)
            Thread.sleep(2_000)
            say("$label after: ${states(label)}")
        }
    }

    @Test
    fun TOG_backAtOnce() {
        launch()
        openItem("トートバッグ 1")
        tap("お気に入り")
        device.pressBack()
        val found = device.wait(androidx.test.uiautomator.Until.hasObject(androidx.test.uiautomator.By.textContains("トートバッグ 1 お気に入り")), 10_000) ||
            device.hasObject(androidx.test.uiautomator.By.descContains("トートバッグ 1 お気に入り"))
        say("back at once: ${if (found) "marked" else "LOST"}")
    }
}
