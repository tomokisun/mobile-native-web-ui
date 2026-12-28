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

    @Test
    fun TOG_states() {
        say(device.executeShellCommand("dumpsys webviewupdate").lines().filter { "Current WebView" in it }.joinToString())
        launch()
        openItem("トートバッグ 1")
        for (round in 1..2) for (label in listOf("お気に入り", "plain")) follow(label) { tap(label) }
        scroll(androidx.test.uiautomator.Direction.DOWN, 0.2f)
        say("after scrolling: ${describe("お気に入り")}, ${describe("plain")}")
        launch()
        openLab("UIキット")
        for (round in 1..2) follow("通知") { expectSwitch("通知").click() }
        launch()
        openLab("入力の部品")
        for (label in listOf("牛乳を入れる", "Mサイズ", "在庫あり")) follow(label) { tap(label) }
    }
}
