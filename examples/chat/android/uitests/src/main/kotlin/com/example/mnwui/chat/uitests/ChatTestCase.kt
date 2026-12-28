package com.example.mnwui.chat.uitests

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.view.accessibility.AccessibilityWindowInfo
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import java.util.regex.Pattern
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Rule
import org.junit.rules.TestRule
import org.junit.runners.model.Statement

abstract class ChatTestCase {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    protected val device: UiDevice = UiDevice.getInstance(instrumentation)

    /** A failure carries the screen, because the emulator is gone by the time anyone reads the log. */
    @get:Rule
    val reportScreen = TestRule { base, description ->
        object : Statement() {
            override fun evaluate() = try {
                base.evaluate()
            } catch (failure: Throwable) {
                picture("failure-${description.methodName}")
                throw AssertionError("${failure.message ?: failure}\n${describeScreen()}", failure)
            } finally {
                stop()
            }
        }
    }

    @Before
    fun prepare() {
        ChatServer.setOnline(true)
        device.wakeUp()
        device.executeShellCommand("cmd locale set-app-locales $APP --locales ja")
        // Leaves out what is hidden from TalkBack, such as covered screens.
        device.setCompressedLayoutHierarchy(true)
    }

    protected fun launch() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        context.startActivity(context.packageManager.getLaunchIntentForPackage(APP)!!.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        assertTrue("the app did not start", device.wait(Until.hasObject(By.pkg(APP)), 20_000))
    }

    protected fun stop() {
        device.executeShellCommand("am force-stop $APP")
    }

    // Finding. WebView content appears as text or content description depending on the element.

    private val web = By.clazz("android.webkit.WebView")

    protected fun find(pattern: Pattern, timeout: Long = 10_000): UiObject2? {
        val deadline = System.currentTimeMillis() + timeout
        do {
            for (selector in listOf(By.text(pattern), By.desc(pattern))) device.findObject(selector.hasAncestor(web))?.let { return it }
            Thread.sleep(150)
        } while (System.currentTimeMillis() < deadline)
        return null
    }

    protected fun expect(text: String, timeout: Long = 10_000): UiObject2 {
        val found = find(Pattern.compile(Pattern.quote(text)), timeout)
        assertNotNull("not found: $text", found)
        return found!!
    }

    protected fun row(name: String, showing: String = "", timeout: Long = 60_000): UiObject2 {
        val found = find(Pattern.compile("${Pattern.quote(name)}.+${Pattern.quote(showing)}.*", Pattern.DOTALL), timeout)
        assertNotNull("no row: $name", found)
        return found!!
    }

    protected fun field(): UiObject2 {
        val found = device.wait(Until.findObject(By.clazz("android.widget.EditText")), 10_000)
        assertNotNull("no text field", found)
        return found
    }

    /** A title in the bar above the page. */
    protected fun expectTitle(title: String, timeout: Long = 20_000): UiObject2 {
        val deadline = System.currentTimeMillis() + timeout
        do {
            device.findObjects(By.text(title)).firstOrNull { runCatching { it.visibleBounds.bottom <= page().top }.getOrDefault(false) }?.let { return it }
            Thread.sleep(150)
        } while (System.currentTimeMillis() < deadline)
        throw AssertionError("no title: $title")
    }

    protected fun page(): Rect = device.findObject(web).visibleBounds

    protected fun keyboardTop(): Int? =
        instrumentation.uiAutomation.windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
            ?.let { window -> Rect().also(window::getBoundsInScreen).top }

    protected fun visibleTexts(): List<String> {
        val page = page().apply { inset(0, 100) }
        return device.findObjects(By.clazz("android.widget.TextView").hasAncestor(web))
            .filter { runCatching { page.contains(it.visibleBounds) }.getOrDefault(false) }.mapNotNull { it.text }
    }

    // Acting

    /** A message sent while the app was closed moves its row up, so such a test waits for the row [showing] it. */
    protected fun openRoom(name: String, showing: String = "") {
        row(name, showing).click()
        expectTitle(name)
        field()
    }

    protected fun goBack() = device.pressBack().let {}

    protected fun openKeyboard() {
        field().click()
        eventually("the field is behind the keyboard or away from it", 15_000) {
            val top = keyboardTop()!!
            field().visibleBounds.bottom in top - 150..top
        }
    }

    protected fun send(text: String) {
        field().text = text
        expect("送信").click()
    }

    /** A drag with a fast end, downwards to older messages. */
    protected fun flingToOlder() {
        val page = page()
        device.swipe(page.centerX(), page.top + page.height() / 5, page.centerX(), page.top + page.height() * 4 / 5, 8)
    }

    // Asserting

    /** In view between the bar and the text field. */
    protected fun expectReadable(text: String, timeout: Long = 10_000) {
        expect(text, timeout)
        var at: Rect? = null
        var fieldTop: Int? = null
        eventually({ "$text is out of view: $at, field from $fieldTop" }, 5_000) {
            at = expect(text, 500).visibleBounds
            fieldTop = fieldTopOnScreen()
            at!!.height() > 30 && at!!.bottom <= fieldTop!! && at!!.top >= page().top
        }
        for (wait in listOf(1_000L, 4_000L)) { Thread.sleep(wait); instrumentation.uiAutomation.clearCache(); fieldTopOnScreen() }
    }

    /**
     * The bounds of the field are no help here. It is sticky, and after a smooth scroll to the end Chromium can go on
     * telling accessibility clients where it was some frames before the end.
     */
    private fun fieldTopOnScreen(): Int? {
        val screen = instrumentation.uiAutomation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
        // Between the text and the round end.
        val x = field().visibleBounds.right - 40
        val bottom = ((keyboardTop() ?: screen.height) - 1 downTo 0).firstOrNull { screen.getPixel(x, it) == FIELD_COLOR } ?: return null
        val top = (bottom downTo 0).first { screen.getPixel(x, it) != FIELD_COLOR } + 1
        android.util.Log.i("ChatTest", "field on screen $top..$bottom, reported ${field().visibleBounds}, page ${page()}")
        return top.takeIf { bottom - top > 60 }
    }

    protected fun eventually(message: String, timeout: Long = 10_000, condition: () -> Boolean) = eventually({ message }, timeout, condition)

    protected fun eventually(message: () -> String, timeout: Long, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeout
        while (System.currentTimeMillis() < deadline) {
            if (runCatching(condition).getOrDefault(false)) return
            // An accessibility client that missed an event keeps an old tree, although the app has the right one.
            instrumentation.uiAutomation.clearCache()
            Thread.sleep(200)
        }
        fail(message())
    }

    protected fun picture(name: String) {
        device.executeShellCommand("mkdir -p $PICTURES")
        device.executeShellCommand("screencap -p $PICTURES/$name.png")
    }

    private fun describeScreen(): String = device.findObjects(By.pkg(APP))
        .filter { runCatching { it.text != null || it.contentDescription != null }.getOrDefault(false) }.take(60)
        .joinToString("\n") { runCatching { "${it.className} '${it.text}' '${it.contentDescription}' ${it.visibleBounds.toShortString()}" }.getOrDefault("gone") }

    companion object {
        const val APP = "com.example.mnwui.chat"
        /** `--theirs` in the web app. Messages of others have it too, but the field is below them. */
        private const val FIELD_COLOR = 0xFFECE6F0.toInt()
        private const val PICTURES = "/sdcard/Pictures/chat"
    }
}
