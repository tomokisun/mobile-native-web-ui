package com.example.mnwui.chat.uitests

import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Color
import android.provider.MediaStore
import android.os.SystemClock
import android.view.WindowInsets
import android.view.WindowManager
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import java.util.regex.Pattern
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * What a person does with a chat app, against the server in `../server`. The server and the app keep
 * what earlier tests wrote, as they would for a person, so every test uses words of its own.
 */
class ChatTest : ChatTestCase() {
    @Test
    fun opensAtTheNewestMessage() {
        ChatServer.say("いちばん新しい", "team")
        launch()
        openRoom("開発チーム", showing = "いちばん新しい")
        expectReadable("いちばん新しい")
        val gestureBar = InstrumentationRegistry.getInstrumentation().context.getSystemService(WindowManager::class.java)
            .maximumWindowMetrics.windowInsets.getInsets(WindowInsets.Type.navigationBars()).bottom
        assertTrue("the field is behind the gesture bar", field().visibleBounds.bottom <= device.displayHeight - gestureBar)
        picture("room")
    }

    @Test
    fun newestMessageStaysAboveTheKeyboard() {
        ChatServer.say("キーボードの前", "ito")
        launch()
        openRoom("伊藤", showing = "キーボードの前")
        expectReadable("キーボードの前")
        openKeyboard()
        expectReadable("キーボードの前")
        picture("keyboard")

        // The keyboard stays for the next message.
        send("test 1")
        expectReadable("test 1")
        assertNotNull("sending closed the keyboard", keyboardTop())
        send("test 2")
        expectReadable("test 2")
        eventually("not delivered") { ChatServer.lastText("ito") == "test 2" }
    }

    @Test
    fun fieldIsAboveTheKeyboardFurtherUp() {
        launch()
        openRoom("開発チーム")
        repeat(2) { flingToOlder() }
        expect("最新のメッセージへ")
        openKeyboard()
        picture("keyboard-further-up")
    }

    @Test
    fun followsMessagesAsTheyCome() {
        launch()
        openRoom("伊藤")
        ChatServer.say("連投", "ito", count = 40, everyMs = 50)
        expectReadable("連投 40", 20_000)
    }

    @Test
    fun staysInPlaceWhileMessagesCome() {
        launch()
        openRoom("開発チーム")
        flingToOlder()
        expect("最新のメッセージへ")
        Thread.sleep(2_000)
        val before = visibleTexts()
        assertTrue(before.size > 2)
        ChatServer.say("上を読んでいる間", "team", count = 5)
        Thread.sleep(2_000)
        assertEquals(before, visibleTexts())
        find(Pattern.compile("最新のメッセージへ.*"))!!.click()
        expectReadable("上を読んでいる間 5")
    }

    @Test
    fun readsOldMessages() {
        launch()
        openRoom("営業部")
        repeat(12) { flingToOlder() }
        picture("old-messages")
        eventually("the page is empty") { visibleTexts().size > 3 }
        assertTrue(ChatServer.requests.count { "/rooms/sales/messages?before=" in it } >= 2)
    }

    @Test
    fun unreadInTheListAfterAMessageElsewhere() {
        launch()
        openRoom("家族")
        ChatServer.say("別の部屋", "person-3")
        Thread.sleep(1_000)
        goBack()
        eventually("the list does not show the message") { "別の部屋" in row("高橋").let { it.text ?: it.contentDescription } }
        openRoom("高橋")
        expectReadable("別の部屋")
        eventually("still unread") { ChatServer.unread("person-3") == 0 }
        goBack()
        row("高橋")
        assertTrue("the tab bar did not come back", device.wait(Until.hasObject(By.pkg(APP).desc("設定")), 10_000))
        picture("rooms")
    }

    @Test
    fun offlineMessagesSurviveTheEndOfTheApp() {
        launch()
        openRoom("家族")
        ChatServer.setOnline(false)
        expectTitle("接続中…")
        for (text in listOf("offline 1", "offline 2")) {
            send(text)
            expectReadable(text)
        }
        assertEquals(2, device.findObjects(By.text("送信待ち")).size + device.findObjects(By.desc("送信待ち")).size)
        picture("offline")
        stop()

        launch()
        row("家族")
        ChatServer.setOnline(true)
        eventually("not delivered", 30_000) { ChatServer.lastText("family") == "offline 2" }
        openRoom("家族")
        expectReadable("offline 2")
        assertNull(find(Pattern.compile("送信待ち"), 500))
    }

    @Test
    fun comesBackFromTheBackground() {
        launch()
        openRoom("伊藤")
        device.pressHome()
        eventually("connected in the background", 20_000) { ChatServer.sockets == 0 }
        ChatServer.say("離れている間", "ito", count = 3)
        launch()
        expectReadable("離れている間 3", 20_000)
    }

    @Test
    fun returnsToTheSamePlaceAfterTheEndOfTheApp() {
        launch()
        openRoom("開発チーム")
        repeat(6) { flingToOlder() }
        Thread.sleep(3_000)
        val before = visibleTexts()
        device.pressHome()
        Thread.sleep(3_000)
        // Ends the process like the system does when memory runs low; the task stays.
        device.executeShellCommand("am kill $APP")
        eventually("the process did not end") { device.executeShellCommand("pidof $APP").isBlank() }
        device.executeShellCommand("am start -n $APP/.MainActivity")
        expectTitle("開発チーム", 60_000)
        var after = emptyList<String>()
        eventually({ "another place: $before became $after" }, 15_000) {
            after = visibleTexts()
            after.intersect(before.toSet()).size >= minOf(3, before.toSet().size)
        }
        picture("restored")
    }

    @Test
    fun sendsAPicture() {
        // The picker shows only what the media library knows.
        val resolver = InstrumentationRegistry.getInstrumentation().context.contentResolver
        val values = ContentValues().apply { put(MediaStore.Images.Media.MIME_TYPE, "image/png") }
        val added = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)!!
        val bitmap = Bitmap.createBitmap(2400, 1800, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.rgb(40, 140, 160)) }
        resolver.openOutputStream(added)!!.use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }

        launch()
        openRoom("家族")
        expect("写真を送る").click()
        device.wait(Until.findObject(By.text("写真を選ぶ")), 10_000).click()
        val photo = device.wait(Until.findObject(By.desc(Pattern.compile("(?s).*(に撮影|Photo taken).*"))), 30_000)
        assertNotNull("no photo in the picker", photo)
        photo.click()
        device.wait(Until.findObject(By.text(Pattern.compile("追加.*|Add.*|完了|Done"))), 3_000)?.click()
        eventually("not delivered", 30_000) { ChatServer.lastIsPicture("family") }
        field()
        picture("picture")
    }

    @Test
    fun menuOfAMessage() {
        ChatServer.say("長押しする", "ito")
        launch()
        openRoom("伊藤", showing = "長押しする")
        expectReadable("長押しする")
        expect("長押しする").click(1_000)
        val copy = device.wait(Until.findObject(By.text("コピー")), 10_000)
        assertNotNull("no menu", copy)
        picture("menu")
        copy.click()
        // Android shows what was copied over the text field for six seconds.
        SystemClock.sleep(8_000)
        openKeyboard()
        device.executeShellCommand("input keyevent 279")
        eventually("not copied") { field().text == "長押しする" }
    }
}
