package com.example.mnwui.demo.uitests

import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BarTest : DemoTest() {
    @Test
    fun BAR01_titleComesFromManifestThenFromScreen() {
        launch()
        openLab("ナビバー")
        expectTitle("ナビバー")
        native("追加")!!.click()
        expectTitle("1回")
    }

    @Test
    fun BAR02_buttonsReachWebAndCanBeDisabledOrRemoved() {
        launch()
        openLab("ナビバー")
        native("追加")!!.click()
        expectTitle("1回")
        findSwitch("ボタンを無効にする")!!.click()
        eventually("button is still enabled") { !native("追加", 0)!!.isEnabled }
        findSwitch("ボタンを消す")!!.click()
        eventually("button is still there") { native("追加", 0) == null }
    }

    @Test
    fun BAR03_largeTitleCollapsesAndExpands() {
        launch()
        val expanded = expectTitle("商品").visibleBounds.height()
        expect("トートバッグ 1")
        scroll(Direction.DOWN, 0.8f)
        eventually("large title did not collapse") { expectTitle("商品", 0).visibleBounds.height() < expanded }
        repeat(2) { scroll(Direction.UP, 1f) }
        eventually("large title did not expand again") { expectTitle("商品", 0).visibleBounds.height() == expanded }
    }

    @Test
    fun BAR04_contentIsNotHiddenByBars() {
        launch()
        val first = expect("トートバッグ 1")
        assertTrue("first row is under the title", first.visibleBounds.top >= expectTitle("商品").visibleBounds.bottom)
        val tabs = native("ラボ")!!.visibleBounds.top
        repeat(40) { if (find("マグカップ 100", 0) == null) scroll(Direction.DOWN, 1f) }
        repeat(2) { scroll(Direction.DOWN, 1f) }
        val last = expect("マグカップ 100").visibleBounds
        assertTrue("last row is under the tab bar", last.bottom <= tabs)
        assertTrue("last row is cut off", last.height() > 40)
    }

    @Test
    fun BAR06_pullToRefreshIsNativeAndEnds() {
        launch()
        val first = expect("トートバッグ 1").visibleCenter
        device.swipe(first.x, first.y, first.x, height * 85 / 100, 40)
        expect("更新 1回")
        Thread.sleep(1_500)
        assertEquals("refresh indicator did not end", false, device.hasObject(By.clazz("android.widget.ProgressBar")))
    }
}
