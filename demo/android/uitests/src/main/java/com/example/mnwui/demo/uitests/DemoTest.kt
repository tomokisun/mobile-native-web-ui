package com.example.mnwui.demo.uitests

import android.content.Context
import android.content.Intent
import android.graphics.Point
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import java.net.HttpURLConnection
import java.net.URL
import java.util.regex.Pattern
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before

/** Drives the demo app from a separate process and finds elements by what TalkBack would perceive. */
abstract class DemoTest {
    protected val device: UiDevice = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    protected val width get() = device.displayWidth
    protected val height get() = device.displayHeight

    @Before
    fun wake() {
        device.wakeUp()
        device.setOrientationNatural()
    }

    @After
    fun stop() {
        device.executeShellCommand("am force-stop $APP")
    }

    protected fun launch(url: String? = null, reset: Boolean = true, extras: Map<String, String> = emptyMap()) {
        if (reset) {
            device.executeShellCommand("pm clear $APP")
            // Only the app speaks Japanese: a Japanese keyboard would compose the typed letters.
            device.executeShellCommand("cmd locale set-app-locales $APP --locales ja")
        }
        val context = ApplicationProvider.getApplicationContext<Context>()
        val intent = if (url == null) context.packageManager.getLaunchIntentForPackage(APP)!!
        else Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(APP)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        intent.putExtra("demoDebugServer", true)
        extras.forEach { (key, value) -> intent.putExtra(key, value) }
        context.startActivity(intent)
        assertTrue("app did not start", device.wait(Until.hasObject(By.pkg(APP)), 20_000))
    }

    // Finding. WebView content appears as text or content description depending on the element.

    /** Matches a label exactly, or a row whose label continues with its detail text. */
    private fun pattern(label: String) = Pattern.compile("^${Pattern.quote(label)}( .*)?$", Pattern.DOTALL)

    protected fun find(label: String, timeout: Long = 10_000): UiObject2? {
        val deadline = System.currentTimeMillis() + timeout
        do {
            for (selector in listOf(By.text(pattern(label)), By.desc(pattern(label)))) {
                device.findObject(selector.inWebView())?.let { return it }
            }
            Thread.sleep(150)
        } while (System.currentTimeMillis() < deadline)
        return null
    }

    private fun BySelector.inWebView() = hasAncestor(By.clazz("android.webkit.WebView"))

    protected fun expect(label: String, timeout: Long = 10_000): UiObject2 {
        val found = find(label, timeout)
        assertNotNull("not found: $label", found)
        return found!!
    }

    protected fun expectContaining(part: String, timeout: Long = 10_000): UiObject2 {
        val found = device.wait(Until.findObject(By.textContains(part)), timeout)
        assertNotNull("not found: $part", found)
        return found
    }

    /** Native views only: anything inside a WebView does not count. */
    protected fun native(text: String, timeout: Long = 10_000): UiObject2? {
        val deadline = System.currentTimeMillis() + timeout
        do {
            device.findObjects(By.text(text)).plus(device.findObjects(By.desc(text)))
                .firstOrNull { !it.isInsideWebView() }?.let { return it }
            Thread.sleep(150)
        } while (System.currentTimeMillis() < deadline)
        return null
    }

    private fun UiObject2.isInsideWebView(): Boolean =
        generateSequence(this) { it.parent }.any { it.className == "android.webkit.WebView" }

    protected fun expectTitle(title: String, timeout: Long = 10_000): UiObject2 {
        val bar = native(title, timeout)
        assertNotNull("no native title: $title", bar)
        return bar!!
    }

    protected fun eventually(message: String, timeout: Long = 10_000, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeout
        while (System.currentTimeMillis() < deadline) {
            if (runCatching(condition).getOrDefault(false)) return
            Thread.sleep(200)
        }
        fail(message)
    }

    // Acting

    protected fun scroll(direction: Direction, percent: Float = 0.6f) {
        device.findObject(By.clazz("android.webkit.WebView")).apply { setGestureMargin(width / 6) }.scroll(direction, percent)
    }

    protected fun tap(label: String) {
        repeat(8) {
            val target = find(label, if (it == 0) 10_000 else 500)
            // Leave room for the tab bar, which can overlap a row that is only partly visible.
            if (target != null && target.visibleCenter.y < height * 0.86 && target.visibleBounds.height() > 8) return target.click()
            scroll(Direction.DOWN, 0.4f)
        }
        fail("could not tap: $label")
    }

    protected fun openTab(name: String) = native(name)!!.click()

    protected fun openLab(row: String) {
        openTab("ラボ")
        tap(row)
    }

    protected fun openItem(name: String) {
        tap(name)
        expectTitle(name)
    }

    protected fun tapUp() {
        val up = device.wait(Until.findObject(By.desc(Pattern.compile("戻る|Navigate up|Back|上へ移動"))), 5_000)
        assertNotNull("no up button", up)
        up.click()
    }

    /** Edge swipe through the system back gesture. A held drag that returns to the edge cancels it. */
    protected fun swipeBack(cancel: Boolean = false) {
        val y = height / 2
        if (cancel) device.swipe(arrayOf(Point(1, y), Point(width / 4, y), Point(width / 4, y), Point(1, y)), 30)
        else device.swipe(1, y, width * 2 / 3, y, 20)
    }

    protected fun type(text: String) {
        device.executeShellCommand("input text $text")
    }

    // Debug server of the demo app

    protected class ShellState(json: JSONObject) {
        val url: String = json.getString("url")
        val depth = json.getInt("depth")
        val live = json.getInt("live")
        val spares = json.getInt("spares")
        val hibernated = json.getInt("hibernated")
        val bundle: String = json.getString("bundle")
    }

    protected fun state() = ShellState(JSONObject(debug("state")))

    protected fun debug(path: String): String = get("http://127.0.0.1:8788/$path")

    protected fun get(address: String): String {
        val connection = URL(address).openConnection() as HttpURLConnection
        connection.connectTimeout = 5_000
        connection.readTimeout = 20_000
        return connection.inputStream.bufferedReader().use { it.readText() }
    }

    companion object {
        const val APP = "com.example.mnwui.demo"
    }
}
