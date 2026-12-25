package com.example.mnwui.demo.uitests

import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AccessibilityTest : DemoTest() {
    @Test
    fun A11Y01_rolesAndNames() {
        launch()
        openItem("トートバッグ 1")
        val like = expect("お気に入り").className
        assertTrue("role is $like", like == "android.widget.ToggleButton" || like == "android.widget.Button")
        assertEquals("android.widget.Button", expect("次の商品").className)
        assertNotNull(device.findObject(By.clazz("android.widget.EditText")))
        openLab("UIキット")
        assertNotNull(device.wait(Until.findObject(By.clazz("android.widget.Switch")), 10_000))
    }

    @Test
    fun A11Y02_focusMovesToTopOfNewScreen() {
        launch()
        openItem("トートバッグ 1")
        eventually("no pane announcement for the new screen") { debug("last-announcement").contains("/items/1") }
    }

    @Test
    fun A11Y03_auditPasses() {
        launch()
        expect("トートバッグ 1")
        assertEquals("[]", debug("accessibility-audit"))
        openItem("トートバッグ 1")
        assertEquals("[]", debug("accessibility-audit"))
        openLab("UIキット")
        expectTitle("UIキット")
        assertEquals("[]", debug("accessibility-audit"))
    }

    @Test
    fun A11Y04_hiddenScreensAreNotInTree() {
        launch()
        openItem("トートバッグ 1")
        eventually("a covered or spare WebView is exposed") { device.findObjects(By.clazz("android.webkit.WebView")).size == 1 }
        assertNull(find("ノート 2", 0))
    }

    @Test
    fun KIT01_componentsWork() {
        launch()
        openLab("UIキット")
        val toggle = device.wait(Until.findObject(By.clazz("android.widget.Switch")), 10_000)
        assertEquals(false, toggle.isChecked)
        toggle.click()
        eventually("switch did not turn on") { device.findObject(By.clazz("android.widget.Switch")).isChecked }
        tap("L")
        eventually("segment was not selected") { expect("L").let { it.isChecked || it.isSelected } }
        device.findObject(By.clazz("android.widget.EditText")).click()
        type("zzz")
        expect("見つかりません")
    }

    @Test
    fun KIT02_usesAndroidStyle() {
        launch()
        openLab("UIキット")
        val toggle = device.wait(Until.findObject(By.clazz("android.widget.Switch")), 10_000).visibleBounds
        // Material switches are 52x32; UISwitch is wider in proportion.
        assertEquals(52.0 / 32.0, toggle.width().toDouble() / toggle.height(), 0.1)
        assertEquals("android", debug("platform"))
    }
}
