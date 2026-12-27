package com.example.mnwui.demo.uitests

import android.graphics.Point
import android.graphics.Rect
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiObject2
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class KitTest : DemoTest() {
    @Test
    fun KIT03_inputsWork() {
        launch()
        openLab("入力の部品")
        expect("注文 牛乳なし M 1杯")
        tap("牛乳を入れる")
        tap("Sサイズ")
        tap("増やす")
        tap("増やす")
        tap("減らす")
        expect("注文 牛乳入り S 2杯")
        tap("セール")
        expect("セールを表示中")
        val field = device.findObject(By.clazz("android.widget.EditText"))
        assertNotNull("no text field", field)
        field.click()
        type("abc")
        expectContaining("メールアドレスの形で")
        type("abc@example.com")
        eventually("the error stayed") { device.findObject(By.textContains("メールアドレスの形で")) == null }
    }

    @Test
    fun KIT04_sliderDoesNotGoBack() {
        launch()
        openLab("入力の部品")
        expect("決定した音量 40")
        val slider = device.findObject(By.clazz("android.widget.SeekBar"))
        assertNotNull("no slider", slider)
        val box = slider.visibleBounds
        drag(Point(box.left + box.width() * 2 / 5, box.centerY()), box.width() * 2 / 5, 0)
        eventually("the value was not committed") { expectContaining("決定した音量").text.substringAfterLast(" ").toInt() in 70..90 }
        expectTitle("入力の部品")
        assertEquals(2, state().depth)
    }

    @Test
    fun KIT05_swipeShowsAndRunsActions() {
        launch()
        openLab("行の操作")
        val first = expect("メール2")
        assertNull(shownAction())
        dragRow(first, -width / 3)
        val action = awaitStill("the action") { shownAction() }
        device.click(action.centerX(), action.centerY())
        expect("メール2を削除")
        eventually("the row stayed") { find("メール2", 0) == null }

        dragRow(expect("メール3"), -width * 7 / 10)
        expect("メール3を削除")
        awaitStill("メール4") { find("メール4", 0)?.visibleBounds }
        tap("メール4")
        expect("メール4を開く")
    }

    @Test
    fun KIT06_verticalDragOnARowScrolls() {
        launch()
        openLab("行の操作")
        val before = expect("メール8").visibleBounds.top
        dragRow(expect("メール8"), -width / 16, -height / 5)
        eventually("the page did not scroll") { expect("メール8").visibleBounds.top < before - height / 10 }
        assertNull(shownAction())
        expectTitle("行の操作")
    }

    @Test
    fun KIT07_rowsMoveByTheirHandle() {
        launch()
        openLab("行の操作")
        tap("順番")
        val from = expect("並べ替え: メール2").visibleCenter
        drag(from, 0, expect("並べ替え: メール4").visibleCenter.y - from.y)
        expect("メール2を4番目へ")
        eventually("the rows kept their order") { expect("並べ替え: メール2").visibleCenter.y > expect("並べ替え: メール4").visibleCenter.y }
    }

    @Test
    fun KIT08_rowActionsAreInTheTree() {
        launch()
        openLab("行の操作")
        expect("メール1")
        eventually("the actions are not in the tree") { actions().size >= 10 }
        // What TalkBack does without any swipe: it moves to the action, and a double tap runs it.
        val action = actions().first()
        assertTrue("the action cannot get the focus", action.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS))
        assertTrue("the action cannot be pressed", action.performAction(AccessibilityNodeInfo.ACTION_CLICK))
        if (find("メール1を削除", 10_000) == null) {
            // Tells an action that cannot be pressed from a page where no press arrives.
            action.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
            val focused = find("メール1を削除", 1_000) == null && shownAction() != null
            actions().first().performAction(AccessibilityNodeInfo.ACTION_CLICK)
            val afterFocus = find("メール1を削除", 5_000) != null
            actions("メール5").first().performAction(AccessibilityNodeInfo.ACTION_CLICK)
            fail("the press did nothing; focus opens the row: $focused, a press then works: $afterFocus, a row can be pressed: ${find("メール5を開く", 5_000) != null}")
        }
        tap("順番")
        assertEquals("android.widget.Button", expect("並べ替え: メール2").className)
    }

    /** Let-go rows and rows below a removed one slide for a moment. */
    private fun awaitStill(name: String, bounds: () -> Rect?): Rect {
        var last: Rect? = null
        eventually("$name does not come to rest") {
            Thread.sleep(300)
            val now = bounds()
            (now != null && now == last).also { last = now }
        }
        return last!!
    }

    private fun dragRow(label: UiObject2, dx: Int, dy: Int = 0) = drag(Point(width * 17 / 20, label.visibleCenter.y), dx, dy)

    /** Holds still at the end, so that speed adds nothing. */
    private fun drag(from: Point, dx: Int, dy: Int) {
        val to = Point(from.x + dx, from.y + dy)
        device.swipe(arrayOf(from, to, to), 40)
    }

    private fun actions(name: String = "削除"): List<AccessibilityNodeInfo> {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        automation.clearCache()
        val found = mutableListOf<AccessibilityNodeInfo>()
        fun visit(node: AccessibilityNodeInfo) {
            if (node.className == "android.widget.Button" && (node.text ?: node.contentDescription)?.toString() == name) found += node
            for (index in 0 until node.childCount) node.getChild(index)?.let(::visit)
        }
        automation.rootInActiveWindow?.let(::visit)
        return found
    }

    /** Where the action of an open row is. The actions of the other rows wait beyond the right edge. */
    private fun shownAction(): Rect? =
        actions().map { Rect().also(it::getBoundsInScreen) }.firstOrNull { it.width() > 20 && it.centerX() < width }
}
