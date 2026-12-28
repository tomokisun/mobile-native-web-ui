package com.example.mnwui.demo.uitests

import android.util.Log
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WebViewLifetimeTest : DemoTest() {
    private fun memo() = device.findObject(By.clazz("android.widget.EditText"))

    @Test
    fun NAV06_previousScreenIsLiveDuringSwipe() {
        launch()
        openItem("トートバッグ 1")
        // The gesture call blocks, so the screen is captured from another thread while the finger is held.
        var pixels: Pixels? = null
        val capture = Thread { Thread.sleep(1_500); pixels = Pixels() }.apply { start() }
        val y = height / 2
        val held = Array(4) { android.graphics.Point(width / 2, y) }
        device.swipe(arrayOf(android.graphics.Point(1, y), *held, android.graphics.Point(1, y)), 100)
        capture.join()
        // The preview scales the current screen away and shows list rows along the left edge.
        assertTrue("previous screen looks blank", pixels!!.inkRatio(0.0, 0.25, 0.3, 0.5) > 0.01)
    }

    @Test
    fun WVW01_liveWebViewsStayBounded() {
        launch()
        openItem("トートバッグ 1")
        val names = listOf("マグカップ", "トートバッグ", "ノート", "デスクライト", "ブランケット")
        for (id in 2..10) {
            tap("次の商品")
            expectTitle("${names[id % 5]} $id")
        }
        // Shown, one below, one spare, plus the visible screens of the other two tabs.
        eventually("live WebViews exceed the budget") { state().let { it.live + it.spares <= 5 } }
        assertEquals(11, state().depth)
        assertTrue(state().hibernated >= 9)
    }

    @Test
    fun WVW02_spareIsReplenished() {
        launch()
        openItem("トートバッグ 1")
        eventually("spare was not replenished") { state().spares >= 1 }
    }

    @Test
    fun WVW03_hibernatedScreenKeepsScrollAndInput() {
        launch()
        // The scroll position used to be lost now and then when going back twice quickly.
        repeat(5) {
            openItem("トートバッグ 1")
            memo().click()
            type("keep")
            closeKeyboard()
            scroll(Direction.DOWN, 0.4f)
            Thread.sleep(1_000)
            val offset = expect("次の商品").visibleBounds.top
            tap("次の商品")
            expectTitle("ノート 2")
            tap("次の商品")
            expectTitle("デスクライト 3")
            eventually("first screen did not hibernate") { state().hibernated >= 1 }
            device.pressBack()
            expectTitle("ノート 2")
            device.pressBack()
            expectTitle("トートバッグ 1")
            assertTrue("scroll position", abs(expect("次の商品").visibleBounds.top - offset) <= 6)
            scroll(Direction.UP, 1f)
            eventually("input was lost") { memo().text == "keep" }
            device.pressBack()
            expectTitle("商品")
        }
    }

    @Test
    fun WVW04_memoryPressureHibernatesAllButVisible() {
        launch()
        // The restored list used to be empty for TalkBack about once in twelve times.
        for (round in 1..5) {
            openItem("トートバッグ 1")
            debug("memory-warning")
            eventually("covered screens stayed alive") { state().live == 1 }
            tap("カートに入れる")
            expect("カート ${round}点")
            device.pressBack()
            expect("ノート 2")
        }
        openItem("ノート 2")
    }

    @Test
    fun WVW05_visibleRendererCrashRestoresScreen() {
        launch()
        openItem("トートバッグ 1")
        memo().click()
        type("keep")
        closeKeyboard()
        debug("kill-renderer")
        // Until the page is gone, its last picture would pass for the restored one.
        eventually("the page did not go down") { state().live == 0 }
        eventually("the page was not started again", 30_000) { state().live >= 1 }
        eventually("screen did not come back with its input", 15_000) { memo().text == "keep" }
        expectTitle("トートバッグ 1")
        scroll(Direction.UP, 1f)
        tap("カートに入れる")
        expect("カート 1点")
    }

    @Test
    fun WVW06_hiddenRendererCrashIsNeverVisible() {
        launch()
        openItem("トートバッグ 1")
        // The renderer is shared, so this ends the covered screen and the spare too.
        debug("kill-renderer")
        expect("お気に入り")
        device.pressBack()
        openItem("ノート 2")
        expect("お気に入り")
    }

    private fun seconds() = System.currentTimeMillis().toBigDecimal().movePointLeft(3).toPlainString()

    /** The CI script records this run and checks every frame (see tools/frames.py). */
    @Test
    fun WVW07_transitionsForRecording() {
        // The emulator renders a page in 500 ms or more. Past the timeout the shell shows its spinner by design.
        launch(extras = mapOf("demoReadyTimeout" to "5000"))
        expect("トートバッグ 1")
        Thread.sleep(1_000)
        Log.i("WVW07", "begin ${seconds()}")
        for (name in listOf("トートバッグ 1", "ノート 2")) {
            openItem(name)
            tapUp()
            expectTitle("商品")
        }
        openItem("トートバッグ 1")
        swipeBack()
        eventually("no spare for the next tab", 30_000) { state().spares >= 1 }
        openTab("アカウント")
        expect("安全な保存")
        openTab("商品")
        expect("トートバッグ 1")
        Log.i("WVW07", "end ${seconds()}")
        // The recorder starts a little after the time the script notes, so its last frames would be of the closed app.
        Thread.sleep(1_000)
    }
}
