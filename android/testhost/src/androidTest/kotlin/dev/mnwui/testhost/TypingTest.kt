package dev.mnwui.testhost

import android.net.Uri
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.webkit.WebView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.children
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import dev.mnwui.shell.ScreenPhase
import org.json.JSONArray
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Types into the screens with a keyboard that composes its text, as the Japanese ones do. */
@RunWith(AndroidJUnit4::class)
class TypingTest {
    private lateinit var scenario: ActivityScenario<MainActivity>

    @Before
    fun start() {
        val keyboard = "dev.mnwui.testhost/.TestKeyboard"
        shell("ime enable $keyboard")
        shell("ime set $keyboard")
        shell("settings put secure show_ime_with_hard_keyboard 1")
        scenario = ActivityScenario.launch(MainActivity::class.java)
        waitFor("first screen") { onMain { it.shell.status }.screens.first().phase == ScreenPhase.Ready }
    }

    @After
    fun stop() {
        scenario.close()
        shell("ime reset")
    }

    // region Helpers

    private fun shell(command: String) =
        ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(command))
            .use { it.readBytes().decodeToString() }

    private fun <T> onMain(block: (MainActivity) -> T): T {
        var result: Result<T>? = null
        scenario.onActivity { activity -> result = runCatching { block(activity) } }
        return result!!.getOrThrow()
    }

    private fun waitFor(what: String, condition: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + 30_000
        while (SystemClock.uptimeMillis() < deadline) {
            if (condition()) return
            SystemClock.sleep(30)
        }
        throw AssertionError(
            "timed out: $what, keyboard ${keyboardHeight()}, field ${js("return document.activeElement?.name ?? null")}, " +
                "values ${js("return [...document.querySelectorAll('input')].map((el) => el.name + '=' + el.value).join()")}, ${onMain { it.shell.status }}",
        )
    }

    private fun findWebViews(view: View): List<WebView> =
        if (view is WebView) listOf(view).filter { it.isShown } else (view as? ViewGroup)?.children?.flatMap(::findWebViews)?.toList().orEmpty()

    /** The first child of the shell holds the spares. */
    private fun webView(activity: MainActivity) = activity.shell.view.children.drop(1).flatMap(::findWebViews).last()

    private fun js(script: String): Any? {
        val latch = CountDownLatch(1)
        var result = "null"
        onMain { activity ->
            webView(activity).evaluateJavascript("(() => { $script })()") {
                result = it
                latch.countDown()
            }
        }
        assertTrue(latch.await(10, TimeUnit.SECONDS))
        return JSONArray("[$result]").opt(0).takeUnless { it == org.json.JSONObject.NULL }
    }

    private fun open(path: String) {
        onMain { it.shell.open(Uri.parse("app://$path")) }
        waitVisible(path)
    }

    private fun waitVisible(url: String) = waitFor("visible $url") {
        val visible = onMain { it.shell.status }.screens.lastOrNull { it.isVisible }
        visible?.url == url && visible.phase == ScreenPhase.Ready
    }

    /** With a finger. */
    private fun touch(selector: String) {
        val center = JSONArray(js("const r = $selector.getBoundingClientRect(); return JSON.stringify([(r.left + r.width / 2) * devicePixelRatio, (r.top + r.height / 2) * devicePixelRatio])") as String)
        val origin = IntArray(2).also { at -> onMain { webView(it).getLocationOnScreen(at) } }
        UiDevice.getInstance(InstrumentationRegistry.getInstrumentation()).click(origin[0] + center.getInt(0), origin[1] + center.getInt(1))
    }

    private fun button(label: String) = "[...document.querySelectorAll('button')].find((b) => b.textContent.includes('$label'))"
    private fun field(name: String) = "document.querySelector('[name=$name]')"
    private fun value(name: String) = js("return ${field(name)}.value")
    private fun focused() = js("return document.activeElement?.name ?? null")
    private fun keyboardHeight() = onMain { ViewCompat.getRootWindowInsets(it.shell.view)?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0 }
    private fun waitKeyboard(open: Boolean) = waitFor(if (open) "keyboard" else "no keyboard") { keyboardHeight() > 0 == open }

    private fun type(block: InputConnection.() -> Unit) = InstrumentationRegistry.getInstrumentation().runOnMainSync {
        TestKeyboard.current!!.currentInputConnection!!.block()
    }

    private fun compose(name: String, vararg texts: String) = texts.forEach { text ->
        type { setComposingText(text, 1) }
        waitFor("$text in $name") { (value(name) as String).endsWith(text) }
    }

    private fun returnKey() = onMain { TestKeyboard.current!!.currentInputEditorInfo.imeOptions and EditorInfo.IME_MASK_ACTION }

    // endregion

    @Test
    fun aScreenOpensWithItsKeyboardAndTheReturnKeyGoesOn() {
        open("/typing?focus")
        waitKeyboard(true)
        assertEquals("family", focused())
        waitFor("next as the return key") { returnKey() == EditorInfo.IME_ACTION_NEXT }
        compose("family", "ｙ", "や", "やまだ")
        type { commitText("山田", 1) }
        waitFor("confirmed") { value("family") == "山田" }
        type { performEditorAction(EditorInfo.IME_ACTION_NEXT) }
        waitFor("next field") { focused() == "phone" }
        js("${field("message")}.focus()")
        waitFor("done as the return key") { returnKey() == EditorInfo.IME_ACTION_DONE }
        type { performEditorAction(EditorInfo.IME_ACTION_DONE) }
        waitKeyboard(false)
    }

    @Test
    fun aFieldThatChangesItsTextDoesNotDisturbAComposition() {
        open("/typing")
        touch(field("phone"))
        waitKeyboard(true)
        compose("phone", "ｋ", "か", "かｎ", "０９")
        type { commitText("０９０", 1) }
        waitFor("half-width") { value("phone") == "090" }
        compose("phone", "－")
        type { commitText("－１", 1) }
        waitFor("half-width again") { value("phone") == "090-1" }
    }

    @Test
    fun sendingInTheMiddleOfACompositionEmptiesTheField() {
        open("/typing")
        touch(field("message"))
        waitKeyboard(true)
        compose("message", "て", "てすと")
        touch(button("送信"))
        waitFor("sent") { js("return document.querySelector('#sent').textContent") == "てすと" }
        waitFor("empty") { value("message") == "" }
        SystemClock.sleep(300)
        assertEquals("", value("message"))
        assertTrue("sending closed the keyboard", keyboardHeight() > 0)
        compose("message", "つぎ")
        type { commitText("次", 1) }
        waitFor("next message") { value("message") == "次" }
    }

    @Test
    fun theNextScreenOpensWithoutTheKeyboard() {
        open("/typing")
        touch(field("message"))
        waitKeyboard(true)
        compose("message", "とちゅう")
        touch(button("次へ"))
        waitVisible("/items/1")
        waitKeyboard(false)
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
        waitVisible("/typing")
        SystemClock.sleep(700)
        assertEquals("とちゅう", value("message"))
        assertEquals("the keyboard came back", 0, keyboardHeight())
    }
}
