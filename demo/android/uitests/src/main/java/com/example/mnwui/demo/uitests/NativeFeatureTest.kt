package com.example.mnwui.demo.uitests

import android.content.ContentValues
import android.graphics.Bitmap
import android.provider.MediaStore
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import java.util.regex.Pattern
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeFeatureTest : DemoTest() {
    private fun openNative() {
        launch()
        openLab("ネイティブ機能")
        expectTitle("ネイティブ機能")
    }

    private fun press(pattern: String, timeout: Long = 15_000) {
        val button = device.wait(Until.findObject(By.text(Pattern.compile(pattern))), timeout)
        assertNotNull("no button: $pattern", button)
        // System dialogs drop taps while they are still opening.
        device.waitForIdle()
        button.click()
        val text = By.text(Pattern.compile(pattern))
        if (!device.wait(Until.gone(text), 3_000)) device.findObject(text)?.click()
    }

    private fun revoke(vararg permissions: String) =
        permissions.forEach { device.executeShellCommand("pm revoke $APP android.permission.$it") }

    @Test
    fun NTV01_alertReturnsChosenButton() {
        openNative()
        tap("アラート")
        assertNotNull(native("続けますか？"))
        tapNative("続ける")
        expectContaining("結果 ok")
    }

    @Test
    fun NTV02_actionSheetReturnsChoiceAndCancel() {
        openNative()
        tap("アクションシート")
        tapNative("選択肢B")
        expectContaining("結果 b")
        tap("アクションシート")
        assertNotNull(native("選択肢B"))
        device.pressBack()
        expectContaining("結果 なし")
    }

    @Test
    fun NTV03_menuReturnsChoice() {
        openNative()
        tap("メニュー")
        tapNative("選択肢A")
        expectContaining("結果 a")
    }

    @Test
    fun NTV04_datePickerReturnsDate() {
        openNative()
        tap("日付ピッカー")
        val day = device.wait(Until.findObject(By.text("20").enabled(true)), 10_000)
            ?: device.wait(Until.findObject(By.descContains("20").enabled(true)), 2_000)
        assertNotNull("no calendar", day)
        day.click()
        press("OK|完了|決定")
        expectContaining("2026-12-20")
    }

    @Test
    fun NTV05_toastAppearsAndLeaves() {
        openNative()
        val row = expect("トースト")
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        // Toasts are not in the view hierarchy; they announce themselves and have a window of their own.
        automation.executeAndWaitForEvent({ row.click() }, { event -> event.text.any { it.toString() == "保存しました" } }, 10_000)
        fun shown() = device.executeShellCommand("dumpsys window windows").contains(Regex("Window #\\d+ Window\\{\\S+ \\S+ Toast"))
        eventually("no toast window") { shown() }
        eventually("toast stayed") { !shown() }
    }

    @Test
    fun NTV06_shareSheetOpensAndReturns() {
        openNative()
        tap("共有")
        assertTrue("no share sheet", device.wait(Until.hasObject(By.textContains("共有する文")), 20_000))
        device.pressBack()
        tap("触覚")
        expect("結果 完了")
    }

    @Test
    fun NTV07_hapticsCompletes() {
        openNative()
        tap("触覚")
        expect("結果 完了")
    }

    @Test
    fun NTV08_photoReachesWeb() {
        // The picker shows only what the media library knows.
        val resolver = InstrumentationRegistry.getInstrumentation().context.contentResolver
        val values = ContentValues().apply { put(MediaStore.Images.Media.MIME_TYPE, "image/png") }
        val picture = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)!!
        resolver.openOutputStream(picture)!!.use { Pixels.capture().compress(Bitmap.CompressFormat.PNG, 100, it) }
        openNative()
        tap("写真")
        val photo = device.wait(Until.findObject(By.desc(Pattern.compile("(?s).*(に撮影|Photo taken).*"))), 30_000)
        assertNotNull("no photo in the picker", photo)
        photo.click()
        device.wait(Until.findObject(By.text(Pattern.compile("追加.*|Add.*|完了|Done"))), 3_000)?.click()
        expectContaining("写真を受け取りました")
    }

    @Test
    fun NTV09_locationAllowed() {
        revoke("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION")
        openNative()
        tap("位置情報")
        press("アプリの使用時のみ|While using the app")
        expectContaining("位置を受け取りました", 30_000)
    }

    @Test
    fun NTV09_locationDenied() {
        revoke("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION")
        openNative()
        tap("位置情報")
        press("許可しない|Don.t allow")
        expectContaining("エラー permission_denied")
    }

    @Test
    fun NTV10_notificationPermission() {
        revoke("POST_NOTIFICATIONS")
        openNative()
        tap("通知の許可")
        press("許可|Allow")
        expectContaining("granted")
    }

    @Test
    fun NTV11_authenticationSuccessAndCancel() {
        device.executeShellCommand("locksettings set-pin 1111")
        try {
            openNative()
            tap("生体認証")
            assertTrue("no system prompt", device.wait(Until.hasObject(By.text("本人確認")), 10_000))
            eventually("the prompt takes no input") { keyboardShown() }
            // Digits that arrive before the field is ready are lost.
            repeat(3) {
                if (!device.hasObject(By.text("本人確認"))) return@repeat
                device.executeShellCommand("input text 1111")
                device.pressEnter()
                device.wait(Until.gone(By.text("本人確認")), 4_000)
            }
            expectContaining("結果 true")
            tap("生体認証")
            assertTrue("no system prompt", device.wait(Until.hasObject(By.text("本人確認")), 10_000))
            device.pressBack()
            // The first back may only close the keyboard.
            if (find("生体認証", 2_000) == null) device.pressBack()
            expectContaining("結果 false")
        } finally {
            device.executeShellCommand("locksettings clear --old 1111")
        }
    }
}

class BridgeTest : DemoTest() {
    @Test
    fun BRG01_unknownMethodFailsInsteadOfHanging() {
        launch()
        openLab("ブリッジ")
        tap("存在しないメソッドを呼ぶ")
        expect("エラー not_found")
    }

    @Test
    fun BRG02_supportsAnswersByVersion() {
        launch()
        openLab("ブリッジ")
        expect("日付ピッカー あり")
        expect("日付ピッカー v99 なし")
        expect("未知の機能 なし")
    }

    @Test
    fun BRG03_foreignOriginCannotCallBridge() {
        val page = InstrumentationRegistry.getInstrumentation().context.assets.open("foreign-page.html").bufferedReader().readText()
        NewsServer(page, "text/html").use {
            launch()
            openLab("ブリッジ")
            tap("外部ページを埋め込む")
            expect("外部ページを埋め込む 呼べない")
        }
    }
}
