package com.example.mnwui.demo.uitests

import android.graphics.Rect
import android.view.accessibility.AccessibilityWindowInfo
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class KeyboardTest : DemoTest() {
    private fun fields() = device.findObjects(By.clazz("android.widget.EditText"))
    private fun keyboardTop(): Int? =
        InstrumentationRegistry.getInstrumentation().uiAutomation.windows
            .firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
            ?.let { window -> Rect().also(window::getBoundsInScreen).top }
    private fun keyboardShown() = device.executeShellCommand("dumpsys input_method").contains("mInputShown=true")

    private fun openBottomField(): UiObject2 {
        launch()
        openLab("入力フォーム")
        device.wait(Until.findObject(By.clazz("android.widget.EditText")), 10_000)
        repeat(4) { scroll(Direction.DOWN, 1f) }
        return fields().last()
    }

    @Test
    fun KEY01_focusedFieldStaysAboveKeyboard() {
        openBottomField().click()
        eventually("keyboard did not open") { keyboardShown() }
        eventually("field is behind the keyboard") {
            val field = device.findObject(By.clazz("android.widget.EditText").focused(true)).visibleBounds
            field.height() > 40 && field.bottom <= keyboardTop()!!
        }
        type("abc")
        expect("入力値 abc")
    }

    @Test
    fun KEY02_layoutReturnsAfterKeyboardCloses() {
        launch()
        openLab("入力フォーム")
        val before = device.wait(Until.findObject(By.clazz("android.widget.EditText")), 10_000).visibleBounds
        fields().first().click()
        eventually("keyboard did not open") { keyboardShown() }
        device.pressBack()
        eventually("keyboard did not close") { !keyboardShown() }
        eventually("layout did not return") { fields().first().visibleBounds == before }
        expectTitle("入力フォーム")
    }

    @Test
    fun KEY04_japaneseInputMatchesValue() {
        openBottomField().text = "日本語の入力"
        assertTrue(expect("入力値 日本語の入力").visibleBounds.height() > 0)
        assertEquals("日本語の入力", fields().last().text)
    }
}
