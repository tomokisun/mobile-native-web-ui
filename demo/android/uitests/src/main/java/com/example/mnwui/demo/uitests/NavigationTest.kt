package com.example.mnwui.demo.uitests

import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NavigationTest : DemoTest() {
    @Test
    fun NAV01_pushShowsRenderedScreen() {
        launch()
        openItem("トートバッグ 1")
        expect("お気に入り")
    }

    @Test
    fun NAV02_slowLoaderPushesSkeletonFirst() {
        launch()
        openLab("遅い画面")
        expectTitle("レビュー", 1_500)
        assertNull(device.findObject(By.textContains("届いてすぐ使い始めました")))
        expectContaining("届いてすぐ使い始めました")
    }

    @Test
    fun NAV03_upButtonReturnsToUsableScreen() {
        launch()
        openItem("トートバッグ 1")
        tapUp()
        expectTitle("商品")
        openItem("ノート 2")
    }

    @Test
    fun NAV04_backGesturePops() {
        launch()
        openItem("トートバッグ 1")
        swipeBack()
        expectTitle("商品")
        openItem("ノート 2")
    }

    @Test
    fun NAV05_cancelledGestureKeepsScreenUsable() {
        launch()
        openItem("トートバッグ 1")
        swipeBack(cancel = true)
        Thread.sleep(1_000)
        assertEquals(2, state().depth)
        tap("カートに入れる")
        expect("カート 1点")
    }

    @Test
    fun NAV07_replaceSwapsCurrentScreen() {
        launch()
        openItem("トートバッグ 1")
        tap("次の商品に差し替え")
        expectTitle("ノート 2")
        assertEquals(2, state().depth)
        device.pressBack()
        expectTitle("商品")
    }

    @Test
    fun NAV08_popToRoot() {
        launch()
        openItem("トートバッグ 1")
        tap("次の商品")
        expectTitle("ノート 2")
        tap("次の商品")
        expectTitle("デスクライト 3")
        tap("商品一覧へ戻る")
        expectTitle("商品")
        assertEquals(1, state().depth)
    }

    @Test
    fun NAV09_modalOpensAndCloses() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expectTitle("評価")
        native("閉じる")!!.click()
        eventually("modal is still open") { native("評価", 0) == null }
        tap("カートに入れる")
        expect("カート 1点")
    }

    @Test
    fun NAV10_sheetDismissesByDraggingDown() {
        launch()
        native("絞り込み")!!.click()
        expect("在庫あり")
        Thread.sleep(1_000)
        val from = expectTitle("絞り込み").visibleCenter
        device.swipe(from.x, from.y, from.x, height - 10, 30)
        eventually("sheet is still open") { find("在庫あり", 0) == null }
        openItem("トートバッグ 1")
    }

    @Test
    fun NAV11_resultReturnsToOpener() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expectTitle("評価")
        tap("5点")
        device.findObject(By.clazz("android.widget.EditText")).click()
        type("good")
        native("送信")!!.click()
        expect("評価する 5点")
    }

    @Test
    fun NAV12_guardAsksBeforeLeaving() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expectTitle("評価")
        device.findObject(By.clazz("android.widget.EditText")).click()
        type("draft")
        native("閉じる")!!.click()
        native("編集を続ける")!!.click()
        assertEquals("draft", device.wait(Until.findObject(By.clazz("android.widget.EditText")), 5_000).text)
        hideKeyboard()
        swipeBack()
        val discard = native("破棄")
        assertNotNull("back gesture must ask too", discard)
        discard!!.click()
        eventually("modal is still open") { native("評価", 0) == null }
    }

    @Test
    fun NAV13_tabsKeepTheirOwnStacks() {
        launch()
        openItem("トートバッグ 1")
        openTab("ラボ")
        expect("ナビバー")
        assertEquals(1, state().depth)
        openTab("商品")
        expectTitle("トートバッグ 1")
        assertEquals(2, state().depth)
        tap("カートに入れる")
    }

    @Test
    fun NAV14_urlOfAnotherTabSwitchesTab() {
        launch()
        openLab("アカウントへ")
        expect("安全な保存")
        assertEquals("/account", state().url)
        eventually("tab is not selected") { device.hasObject(By.selected(true).hasDescendant(By.text("アカウント"))) || device.hasObject(By.selected(true).text("アカウント")) }
    }

    @Test
    fun NAV15_externalLinkOpensInAppBrowser() {
        launch()
        openItem("トートバッグ 1")
        tap("メーカーのサイト")
        assertTrue("no browser came up", device.wait(Until.gone(By.pkg(APP).depth(0)), 20_000))
        device.pressBack()
        expectTitle("トートバッグ 1")
        assertEquals("/items/1", state().url)
    }

    @Test
    fun NAV16_doubleTapPushesOnce() {
        launch()
        val center = expect("トートバッグ 1").visibleCenter
        device.click(center.x, center.y)
        device.click(center.x, center.y)
        expectTitle("トートバッグ 1")
        Thread.sleep(1_500)
        assertEquals(2, state().depth)
    }

    @Test
    fun NAV17_routeCanBeNative() {
        launch()
        openLab("ネイティブ画面")
        assertNotNull(native("ネイティブで描いた画面"))
        assertEquals("/lab/native-screen", state().url)
        device.pressBack()
        expect("ナビバー")
    }

    @Test
    fun NAV18_unknownRouteKeepsScreenUsable() {
        launch()
        openLab("存在しない画面")
        Thread.sleep(1_000)
        assertEquals("/lab", state().url)
        tap("ナビバー")
        expectTitle("ナビバー")
    }

    @Test
    fun NAV19_deepLinkOpensScreenColdAndWarm() {
        launch("mnwuidemo://items/7")
        expectTitle("ノート 7", 20_000)
        launch("mnwuidemo://items/8", reset = false)
        expectTitle("デスクライト 8")
    }

    @Test
    fun NAV20_backAtRootLeavesApp() {
        launch()
        expect("トートバッグ 1")
        device.pressBack()
        assertTrue("still in the app", device.wait(Until.gone(By.pkg(APP).depth(0)), 10_000))
    }

    private fun hideKeyboard() {
        if (device.executeShellCommand("dumpsys input_method").contains("mInputShown=true")) device.pressBack()
        Thread.sleep(500)
    }
}
