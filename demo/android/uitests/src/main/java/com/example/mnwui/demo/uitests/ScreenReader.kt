package com.example.mnwui.demo.uitests

import android.accessibilityservice.AccessibilityService
import android.app.UiAutomation
import android.content.Intent
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.UiDevice
import org.junit.Assert.assertTrue
import org.junit.Assert.fail

/**
 * Stands in for TalkBack, which the emulator does not have: it finds buttons and presses them, and says nothing.
 * The test tool can't do that itself. As long as no screen reader runs, WebView does not learn which elements can
 * be pressed, and drops a press that comes through the accessibility tree without a word.
 */
class ScreenReader : AccessibilityService() {
    override fun onServiceConnected() { running = this }
    override fun onUnbind(intent: Intent?): Boolean { running = null; return super.onUnbind(intent) }
    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    fun buttons(name: String) = rootInActiveWindow?.buttons(name).orEmpty()

    /** Moves to the first button of that name and double-taps. */
    fun press(name: String) {
        val button = buttons(name).first()
        assertTrue("$name cannot get the focus", button.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS))
        assertTrue("$name cannot be pressed", button.performAction(AccessibilityNodeInfo.ACTION_CLICK))
    }

    companion object {
        @Volatile private var running: ScreenReader? = null

        /** Start the app inside `test`. Look at the screen through `device` only: `uiAutomation` ends every service. */
        fun use(device: UiDevice, test: (ScreenReader) -> Unit) {
            val configurator = Configurator.getInstance()
            val flags = configurator.uiAutomationFlags
            configurator.uiAutomationFlags = UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES
            try {
                device.executeShellCommand("settings put secure enabled_accessibility_services com.example.mnwui.demo.uitests/.ScreenReader")
                device.executeShellCommand("settings put secure accessibility_enabled 1")
                val deadline = System.currentTimeMillis() + 10_000
                while (running == null && System.currentTimeMillis() < deadline) Thread.sleep(100)
                test(running ?: return fail("the screen reader did not start"))
            } finally {
                device.executeShellCommand("settings delete secure enabled_accessibility_services")
                configurator.uiAutomationFlags = flags
            }
        }
    }
}

fun AccessibilityNodeInfo.buttons(name: String): List<AccessibilityNodeInfo> {
    val found = mutableListOf<AccessibilityNodeInfo>()
    fun visit(node: AccessibilityNodeInfo) {
        if (node.className == "android.widget.Button" && (node.text ?: node.contentDescription)?.toString() == name) found += node
        for (index in 0 until node.childCount) node.getChild(index)?.let(::visit)
    }
    visit(this)
    return found
}
