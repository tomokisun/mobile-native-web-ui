package com.example.mnwui.demo.uitests

import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import java.util.regex.Pattern
import kotlin.math.abs
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WebFeelTest : DemoTest() {
    private val selectionMenu = By.desc(Pattern.compile("コピー|Copy|すべて選択|Select all"))

    @After
    fun restoreSettings() {
        device.executeShellCommand("cmd uimode night no")
        device.executeShellCommand("settings put system font_scale 1.0")
    }

    private fun longPress(target: UiObject2, millis: Int = 1_200) {
        val c = target.visibleCenter
        device.swipe(c.x, c.y, c.x, c.y, millis / 5)
    }

    @Test
    fun WEB01_longPressOnControlsDoesNotSelect() {
        launch()
        openLab("文字とジェスチャー")
        for (label in listOf("選択できない見出し", "押した回数 0", "選択できない段落です。")) {
            longPress(expect(label))
            assertFalse("menu after long press on $label", device.wait(Until.hasObject(selectionMenu), 1_000))
        }
    }

    @Test
    fun WEB02_selectableTextCanBeSelected() {
        launch()
        openLab("文字とジェスチャー")
        longPress(expectContaining("選択できる本文です"))
        assertTrue(device.wait(Until.hasObject(selectionMenu), 5_000))
    }

    @Test
    fun WEB03_doubleTapAndPinchDoNotZoom() {
        launch()
        openLab("文字とジェスチャー")
        val before = expect("選択できない見出し").visibleBounds
        repeat(2) { device.click(before.centerX(), before.centerY()) }
        device.findObject(By.clazz("android.webkit.WebView")).pinchOpen(0.7f)
        Thread.sleep(1_000)
        assertEquals(before, expect("選択できない見出し").visibleBounds)
    }

    @Test
    fun WEB04_focusDoesNotZoom() {
        launch()
        openLab("入力フォーム")
        val field = device.wait(Until.findObject(By.clazz("android.widget.EditText")), 10_000)
        val width = field.visibleBounds.width()
        field.click()
        Thread.sleep(1_500)
        assertEquals(width, device.findObject(By.clazz("android.widget.EditText")).visibleBounds.width())
    }

    @Test
    fun WEB05_longPressOnLinkShowsNothing() {
        launch()
        openLab("文字とジェスチャー")
        val link = expect("商品1へのリンク")
        val windows = InstrumentationRegistry.getInstrumentation().uiAutomation.windows.size
        longPress(link, 1_500)
        assertFalse(device.wait(Until.hasObject(selectionMenu), 1_000))
        assertEquals("something opened", windows, InstrumentationRegistry.getInstrumentation().uiAutomation.windows.size)
        assertEquals("/lab/text", state().url)
    }

    @Test
    fun WEB06_rowShowsPressedState() {
        launch()
        openTab("ラボ")
        val row = expect("UIキット").visibleBounds
        val top = (row.top + 8.0) / height
        val rowHeight = (row.height() - 16.0) / height
        val before = Pixels().meanLuminance(0.6, top, 0.2, rowHeight)
        var during = before
        val capture = Thread { Thread.sleep(800); during = Pixels().meanLuminance(0.6, top, 0.2, rowHeight) }.apply { start() }
        device.swipe(row.centerX(), row.centerY(), row.centerX(), row.centerY(), 500)
        capture.join()
        assertTrue("no pressed state", abs(before - during) > 0.02)
        assertTrue("looks like the default tap highlight", abs(before - during) < 0.3)
    }

    @Test
    fun WEB07_followsDarkMode() {
        device.executeShellCommand("cmd uimode night no")
        launch()
        expect("トートバッグ 1")
        assertTrue(Pixels().meanLuminance(0.55, 0.4, 0.1, 0.3) > 0.8)
        device.executeShellCommand("cmd uimode night yes")
        eventually("page stayed light") { Pixels().meanLuminance(0.55, 0.4, 0.1, 0.3) < 0.25 }
        openItem("トートバッグ 1")
        assertTrue(Pixels().meanLuminance(0.94, 0.4, 0.05, 0.3) < 0.3)
    }

    @Test
    fun WEB08_largestTextGrowsWithoutOverflow() {
        launch()
        openLab("文字とジェスチャー")
        val normal = expect("選択できない段落です。").visibleBounds.height()
        stop()
        device.executeShellCommand("settings put system font_scale 2.0")
        launch()
        openLab("文字とジェスチャー")
        assertTrue(expect("選択できない段落です。").visibleBounds.height() > normal * 1.4)
        // The page may be replaced in the tree while it is read, so it is found again each time.
        eventually("page scrolls sideways") {
            val page = device.findObject(By.clazz("android.webkit.WebView"))
            !page.isScrollable || page.findObjects(By.textContains("")).none { it.visibleBounds.right > width }
        }
    }

    @Test
    fun WEB09_pageDoesNotMoveSideways() {
        launch()
        openLab("文字とジェスチャー")
        val x = expect("選択できない見出し").visibleBounds.left
        device.swipe(width * 3 / 4, height / 2, width / 4, height / 2, 20)
        assertEquals(x, expect("選択できない見出し").visibleBounds.left)
    }
}
