package com.example.mnwui.demo.uitests

import android.graphics.Rect
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** What impatient hands, bad networks and dying processes do to the shell. */
class StressTest : DemoTest() {
    private fun memo() = device.findObject(By.clazz("android.widget.EditText"))

    private fun Rect.press() = device.click(centerX(), centerY())

    @Test
    fun STR01_longSessionStaysBounded() {
        launch()
        for (round in 1..(InstrumentationRegistry.getArguments().getString("rounds")?.toInt() ?: 15)) {
            openItem("トートバッグ 1")
            tap("評価する")
            expectTitle("評価")
            tapNative("閉じる")
            eventually("modal is still open") { native("評価", 0) == null }
            openTab("ラボ")
            expectTitle("ラボ")
            openTab("アカウント")
            expectTitle("アカウント")
            openTab("商品")
            tap("カートに入れる")
            expect("カート ${round}点")
            tapUp()
            expectTitle("商品")
        }
        eventually("live WebViews exceed the budget") { state().let { it.live + it.spares <= 5 } }
        assertEquals(1, state().depth)
    }

    @Test
    fun STR02_twoRowsAtOnceOpenOneScreen() {
        launch()
        repeat(5) {
            val first = expect("トートバッグ 1").visibleBounds
            val second = expect("ノート 2").visibleBounds
            first.press()
            second.press()
            expectTitle("トートバッグ 1")
            Thread.sleep(1_500)
            assertEquals(2, state().depth)
            tapUp()
            expectTitle("商品")
        }
        openItem("ノート 2")
    }

    @Test
    fun STR03_hammeringBackKeepsStackAndScreenInStep() {
        launch()
        openItem("トートバッグ 1")
        for (name in listOf("ノート 2", "デスクライト 3", "ブランケット 4")) {
            tap("次の商品")
            expectTitle(name)
        }
        val up = device.findObject(By.desc("戻る")).visibleBounds
        repeat(3) { up.press() }
        Thread.sleep(1_500)
        var state = state()
        assertTrue("back did nothing", state.depth < 5)
        val names = listOf("トートバッグ 1", "ノート 2", "デスクライト 3")
        while (state.depth > 1) {
            assertEquals("/items/${state.depth - 1}", state.url)
            expectTitle(names[state.depth - 2])
            val before = state.depth
            tapUp()
            eventually("back did nothing") { state().depth < before }
            state = state()
        }
        expectTitle("商品")
        openItem("ノート 2")
    }

    @Test
    fun STR04_repeatedlyCancelledSwipesChangeNothing() {
        launch()
        openItem("トートバッグ 1")
        repeat(10) { swipeBack(cancel = true) }
        Thread.sleep(1_000)
        assertEquals(2, state().depth)
        tap("カートに入れる")
        expect("カート 1点")
        swipeBack()
        expectTitle("商品")
        openItem("ノート 2")
    }

    @Test
    fun STR05_leavingBeforeTheLoaderFinishes() {
        launch()
        openLab("遅い画面")
        expectTitle("レビュー")
        tapUp()
        expectTitle("ラボ")
        Thread.sleep(11_000)
        assertEquals(1, state().depth)
        tap("ナビバー")
        eventually("the next screen did not open") { state().url == "/lab/bar" }
    }

    @Test
    fun STR06_loaderFinishesBehindAnotherTab() {
        launch()
        openLab("遅い画面")
        expectTitle("レビュー")
        openTab("アカウント")
        expectTitle("アカウント")
        Thread.sleep(11_000)
        openTab("ラボ")
        expectContaining("届いてすぐ使い始めました")
    }

    @Test
    fun STR07_connectionCutMidResponse() {
        launch()
        NewsServer("途中で切れるお知らせ", isCut = true).use {
            openLab("お知らせ")
            assertNotNull("no error screen", native("再試行"))
        }
        NewsServer("新しいお知らせです").use {
            tapNative("再試行")
            expectContaining("新しいお知らせです")
        }
        assertNull(native("再試行", 0))
    }

    @Test
    fun STR08_processDiesDuringPush() {
        launch()
        repeat(3) {
            val row = expect("トートバッグ 1", 20_000).visibleBounds
            eventually("no spare", 20_000) { state().spares > 0 }
            row.press()
            // A tap dies with a page that has not handled it yet. The push begins when it takes the spare.
            val end = System.currentTimeMillis() + 5_000
            while (state().run { spares > 0 && depth == 1 } && System.currentTimeMillis() < end) Thread.sleep(5)
            debug("kill-renderer")
            expectTitle("トートバッグ 1", 20_000)
            expect("お気に入り", 20_000)
            tapUp()
            expectTitle("商品")
        }
        openItem("ノート 2")
    }

    @Test
    fun STR09_processDiesUnderModal() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expectTitle("評価")
        device.findObjects(By.clazz("android.widget.EditText")).last().click()
        type("draft")
        closeKeyboard()
        Thread.sleep(1_000)
        debug("kill-renderer")
        eventually("the page did not go down") { state().live == 0 }
        eventually("the modal did not come back with its input", 30_000) {
            device.findObjects(By.clazz("android.widget.EditText")).last().text == "draft"
        }
        tapNative("閉じる")
        tapNative("破棄")
        eventually("modal is still open") { native("評価", 0) == null }
        tap("カートに入れる")
        expect("カート 1点")
    }

    @Test
    fun STR10_repeatedTripsToTheBackground() {
        launch()
        openItem("トートバッグ 1")
        memo().click()
        type("keep")
        repeat(8) {
            device.pressHome()
            Thread.sleep(500)
            launch(reset = false)
            expectTitle("トートバッグ 1")
        }
        eventually("input was lost") { memo().text == "keep" }
        tap("カートに入れる")
        expect("カート 1点")
    }

    @Test
    fun STR11_rotationKeepsScreenAndInput() {
        launch()
        openItem("トートバッグ 1")
        memo().click()
        type("keep")
        closeKeyboard()
        try {
            device.setOrientationLeft()
            eventually("did not rotate") { width > height }
            expectTitle("トートバッグ 1", 20_000)
            eventually("input was lost in landscape", 20_000) { memo().text == "keep" }
            eventually("the page kept its old width") { memo().visibleBounds.width() > width * 0.6 }
        } finally {
            device.setOrientationNatural()
        }
        eventually("did not rotate back") { width < height }
        expectTitle("トートバッグ 1", 20_000)
        eventually("input was lost in portrait", 20_000) { memo().text == "keep" }
        assertEquals(2, state().depth)
        tap("カートに入れる")
        expect("カート 1点")
    }

    @Test
    fun STR12_goingBackWithTheKeyboardOpen() {
        launch()
        val top = expect("トートバッグ 1").visibleBounds.top
        openItem("トートバッグ 1")
        memo().click()
        eventually("keyboard did not open") { keyboardShown() }
        tapUp()
        expectTitle("商品")
        eventually("keyboard did not close") { !keyboardShown() }
        eventually("the list moved") { abs(expect("トートバッグ 1").visibleBounds.top - top) <= 6 }
        openTab("ラボ")
        expectTitle("ラボ")
    }
}
