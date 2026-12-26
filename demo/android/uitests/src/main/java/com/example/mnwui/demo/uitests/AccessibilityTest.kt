package com.example.mnwui.demo.uitests

import android.graphics.Rect
import android.view.accessibility.AccessibilityEvent
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckPreset
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckResult.AccessibilityCheckResultType
import com.google.android.apps.common.testing.accessibility.framework.uielement.AccessibilityHierarchyAndroid
import java.util.Locale
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AccessibilityTest : DemoTest() {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    @Test
    fun A11Y01_rolesAndNames() {
        launch()
        openItem("トートバッグ 1")
        val like = expect("お気に入り").className
        assertTrue("role is $like", like == "android.widget.ToggleButton" || like == "android.widget.Button")
        assertEquals("android.widget.Button", expect("次の商品").className)
        assertNotNull(device.findObject(By.clazz("android.widget.EditText")))
        openLab("UIキット")
        expectSwitch("通知")
    }

    @Test
    fun A11Y02_focusMovesToTopOfNewScreen() {
        launch()
        val row = expect("トートバッグ 1")
        // TalkBack reads a pane that appears and moves its focus into it.
        val panes = AccessibilityEvent.CONTENT_CHANGE_TYPE_PANE_APPEARED or AccessibilityEvent.CONTENT_CHANGE_TYPE_PANE_TITLE
        instrumentation.uiAutomation.executeAndWaitForEvent(
            { row.click() },
            { event ->
                event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED && event.contentChangeTypes and panes != 0 &&
                    event.text.any { it.toString() == "トートバッグ 1" }
            },
            10_000,
        )
    }

    @Test
    fun A11Y03_auditPasses() {
        launch()
        expect("トートバッグ 1")
        audit()
        openItem("トートバッグ 1")
        audit()
        openLab("UIキット")
        expectTitle("UIキット")
        audit()
    }

    /** The checks behind Accessibility Scanner. */
    private fun audit() {
        device.waitForIdle()
        val hierarchy = AccessibilityHierarchyAndroid.newBuilder(instrumentation.uiAutomation.rootInActiveWindow, instrumentation.context).build()
        val problems = AccessibilityCheckPreset.getAccessibilityHierarchyChecksForPreset(AccessibilityCheckPreset.LATEST)
            .flatMap { it.runCheckOnHierarchy(hierarchy) }
            .filter { it.type == AccessibilityCheckResultType.ERROR }
            .map { "${it.sourceCheckClass.simpleName}: ${it.getMessage(Locale.ENGLISH)} ${it.element?.run { "$className $boundsInScreen ${text ?: contentDescription}" }}" }
        assertEquals("", problems.joinToString("\n"))
    }

    @Test
    fun A11Y04_hiddenScreensAreNotInTree() {
        launch()
        openItem("トートバッグ 1")
        eventually("a covered or spare WebView is exposed") { 
            // The page inside a WebView reports the same class as the WebView.
            device.findObjects(By.clazz("android.webkit.WebView").hasAncestor(By.clazz("android.webkit.WebView"))).size == 1
         }
        assertNull(find("ノート 2", 0))
        tap("評価する")
        expectTitle("評価")
        eventually("the screen under a modal is exposed") { find("カートに入れる", 0) == null }
    }

    @Test
    fun KIT01_componentsWork() {
        launch()
        openLab("UIキット")
        val toggle = expectSwitch("通知")
        expectNewLook("switch did not turn on", toggle.visibleBounds) { toggle.click() }
        val segment = expect("L")
        expectNewLook("segment was not selected", segment.visibleBounds) { segment.click() }
        device.findObject(By.clazz("android.widget.EditText")).click()
        type("zzz")
        closeKeyboard()
        reveal("見つかりません")
    }

    private fun expectNewLook(message: String, area: Rect, act: () -> Unit) {
        fun luminance() = Pixels().meanLuminance(
            area.left.toDouble() / width, area.top.toDouble() / height, area.width().toDouble() / width, area.height().toDouble() / height,
        )
        val before = luminance()
        act()
        eventually(message) { abs(luminance() - before) > 0.008 }
    }

    @Test
    fun KIT02_usesAndroidStyle() {
        launch()
        openLab("UIキット")
        val toggle = expectSwitch("通知").visibleBounds
        // Material switches are 52x32; UISwitch is wider in proportion.
        assertEquals(52.0 / 32.0, toggle.width().toDouble() / toggle.height(), 0.1)
    }
}
