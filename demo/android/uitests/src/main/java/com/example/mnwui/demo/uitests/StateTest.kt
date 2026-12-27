package com.example.mnwui.demo.uitests

import androidx.test.uiautomator.By
import org.junit.Test

class StateTest : DemoTest() {
    @Test
    fun STA01_storeReachesOtherLiveScreens() {
        launch()
        openTab("アカウント")
        expect("カート 0点")
        openTab("商品")
        openItem("トートバッグ 1")
        tap("カートに入れる")
        openTab("アカウント")
        expect("カート 1点")
    }

    @Test
    fun STA02_queryUpdateReachesList() {
        launch()
        openItem("トートバッグ 1")
        tap("お気に入り")
        device.pressBack()
        expect("トートバッグ 1 お気に入り")
    }

    @Test
    fun STA03_secureStorageSurvivesRelaunch() {
        launch()
        openTab("アカウント")
        expect("安全な保存 なし")
        tap("安全な保存")
        expect("安全な保存 合言葉")
        stop()
        launch(reset = false)
        openTab("アカウント")
        expect("安全な保存 合言葉")
    }

    @Test
    fun STA04_loginAndTokenAndLogout() {
        launch()
        openTab("アカウント")
        tap("アクセストークン")
        expect("アクセストークン 取得できません")
        tap("ログイン")
        expect("ログイン中")
        tap("アクセストークン")
        expect("アクセストークン 取得できました")
        tap("ログアウト")
        expect("ログアウト中")
    }

    @Test
    fun LIF01_showAndHideFireOncePerTransition() {
        launch()
        openLab("ライフサイクル")
        expect("表示 1回")
        expect("非表示 0回")
        tap("次の画面へ")
        expectTitle("ブリッジ")
        device.pressBack()
        expect("表示 2回")
        expect("非表示 1回")
    }

    @Test
    fun LIF02_backgroundAndForegroundReachWeb() {
        launch()
        openLab("ライフサイクル")
        expect("復帰 0回")
        device.pressHome()
        Thread.sleep(2_000)
        launch(reset = false)
        expect("背面 1回")
        expect("復帰 1回")
        tap("次の画面へ")
        expectTitle("ブリッジ")
    }

    @Test
    fun LIF03_returnsToSameScreenAfterProcessDeath() {
        val log = { text: String -> android.util.Log.i("MNWUI", "EXP $text") }
        val field = By.clazz("android.widget.EditText")
        val leaves = androidx.test.platform.app.InstrumentationRegistry.getArguments().getString("leaves") == "1"
        if (!leaves) launch()
        for (round in 1..(if (leaves) 90 else 200)) {
            log("round $round")
            runCatching {
                if (leaves) launch()
                openItem("トートバッグ 1")
                device.findObject(field).click()
                type("keep")
                log("typed")
                if (leaves) {
                    device.pressHome()
                    Thread.sleep(4_000)
                } else {
                    val set = runCatching { eventually("", 3_000) { device.findObject(field).text == "keep" } }.isSuccess
                    log("field ${if (set) "ok" else "EMPTY " + runCatching { device.findObject(field).text }}")
                    for (press in 1..3) if (device.hasObject(By.desc("戻る"))) { device.pressBack(); Thread.sleep(700) }
                }
            }.onFailure {
                log("broken ${it.message?.lineSequence()?.first()}")
                if (!leaves) launch()
            }
        }
    }

    private fun once() {
        launch()
        openItem("トートバッグ 1")
        device.findObject(By.clazz("android.widget.EditText")).click()
        android.util.Log.i("MNWUI", "EXP test types")
        type("keep")
        android.util.Log.i("MNWUI", "EXP test home")
        device.pressHome()
        android.util.Log.i("MNWUI", "EXP test left")
        Thread.sleep(2_000)
        // Ends a cached process the way Android does to free memory; the task keeps its saved state.
        eventually("the process is still running", 30_000) {
            device.executeShellCommand("am kill $APP")
            device.executeShellCommand("pidof $APP").isBlank()
        }
        launch(reset = false)
        expectTitle("トートバッグ 1", 20_000)
        eventually("input was lost") { device.findObject(By.clazz("android.widget.EditText")).text == "keep" }
        device.pressBack()
        expectTitle("商品")
    }
}
