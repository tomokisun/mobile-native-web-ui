package com.example.mnwui.demo.uitests

import android.app.UiAutomation
import android.content.Context
import android.content.Intent
import android.graphics.Point
import android.net.Uri
import android.graphics.Rect
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import java.net.HttpURLConnection
import java.net.URL
import java.util.regex.Pattern
import org.json.JSONObject
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Rule
import org.junit.rules.TestRule
import org.junit.runners.model.Statement

/** Asking for it with other flags would start it anew, and end the `ScreenReader`. */
internal val uiAutomation: UiAutomation
    get() = InstrumentationRegistry.getInstrumentation().getUiAutomation(Configurator.getInstance().uiAutomationFlags)

/** Drives the demo app from a separate process and finds elements by what TalkBack would perceive. */
abstract class DemoTest {
    protected val device: UiDevice = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
    protected val width get() = device.displayWidth
    protected val height get() = device.displayHeight

    /** Fails with what was on screen, because the emulator is gone by the time anyone reads the log. */
    @get:Rule
    val reportScreen = TestRule { base, _ ->
        object : Statement() {
            override fun evaluate() = try {
                base.evaluate()
            } catch (failure: Throwable) {
                throw AssertionError("${failure.message ?: failure}\n${describeScreen()}", failure)
            } finally {
                stop()
            }
        }
    }

    @Before
    fun wake() {
        device.wakeUp()
        device.setOrientationNatural()
        device.pressHome()
        // Leaves out what is hidden from TalkBack, such as covered screens.
        device.setCompressedLayoutHierarchy(true)
    }

    protected fun stop() {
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
        // The first launch on a new emulator takes three times as long, which is not for the tests to wait for. Android
        // once left an app that was on screen out of its list of windows for over 20 seconds then.
        assertTrue("app did not start", device.wait(Until.hasObject(By.pkg(APP)), if (isWarm) 20_000 else 60_000))
        // Its views can be found while the launch screen still covers them, and a tap then goes nowhere.
        eventually("the app is not on screen", 30_000) { debug("focused") == "true" }
        if (!isWarm) device.wait(Until.hasObject(By.clazz("android.widget.Button").inWebView()), 30_000)
        isWarm = true
    }

    // Finding. WebView content appears as text or content description depending on the element.

    /** Matches a label exactly, or a row whose label continues with its detail text. A row that is not a button runs them together. */
    private fun pattern(label: String) = Pattern.compile("^${label.split(" ").joinToString("\\s*", transform = Pattern::quote)}( .*)?$", Pattern.DOTALL)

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
    protected fun native(text: String, timeout: Long = 10_000, where: (UiObject2) -> Boolean = { true }): UiObject2? {
        val deadline = System.currentTimeMillis() + timeout
        do {
            device.findObjects(By.text(text)).plus(device.findObjects(By.desc(text)))
                .firstOrNull { runCatching { !it.isInsideWebView() && where(it) }.getOrDefault(false) }?.let { return it }
            Thread.sleep(150)
        } while (System.currentTimeMillis() < deadline)
        return null
    }

    private fun UiObject2.isInsideWebView(): Boolean =
        generateSequence(this) { it.parent }.any { it.className == "android.webkit.WebView" }

    protected fun expectTitle(title: String, timeout: Long = 10_000): UiObject2 {
        // The tab bar may show the same word at the bottom.
        val bar = native(title, timeout) { it.visibleCenter.y < height / 2 }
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

    private fun nodes(): List<String> {
        val found = mutableListOf<String>()
        fun visit(node: AccessibilityNodeInfo?) {
            node ?: return
            val label = listOfNotNull(node.text, node.contentDescription).joinToString(" / ").take(60)
            found += "${node.className?.toString()?.substringAfterLast('.')} \"$label\" ${Rect().also(node::getBoundsInScreen).toShortString()}${if (node.isVisibleToUser) "" else " hidden"}"
            for (index in 0 until node.childCount) visit(node.getChild(index))
        }
        runCatching { visit(uiAutomation.rootInActiveWindow) }
        return found
    }

    /** An accessibility client that missed an event keeps an old tree, although the app has the right one. */
    private fun compareNodes(): String {
        val known = nodes()
        uiAutomation.clearCache()
        val actual = nodes()
        return "${known.size} known to the client, ${actual.size} in the app" +
            (known - actual.toSet()).take(12).joinToString("") { "\n  only the client: $it" } + (actual - known.toSet()).take(12).joinToString("") { "\n  only the app: $it" }
    }

    private fun describeScreen(): String = buildString {
        appendLine("nodes: ${compareNodes()}")
        appendLine("state: " + runCatching { debug("state") }.getOrElse { it.toString() })
        appendLine("the pages got: " + runCatching { debug("touches") }.getOrElse { it.toString() })
        appendLine("ink: " + runCatching { Pixels().inkRatio(0.0, 0.2, 1.0, 0.6) }.getOrNull())
        var left = 70
        fun visit(node: AccessibilityNodeInfo, indent: String) {
            if (left == 0) return
            val label = listOfNotNull(node.text, node.contentDescription).joinToString(" / ").take(60)
            val flags = listOfNotNull(
                "hidden".takeIf { !node.isVisibleToUser }, "disabled".takeIf { !node.isEnabled },
                "checkable".takeIf { node.isCheckable }, "checked".takeIf { node.isChecked }, "focused".takeIf { node.isFocused },
                node.stateDescription?.let { "state=$it" }, node.extras.getCharSequence("AccessibilityNodeInfo.roleDescription")?.let { "role=$it" },
            ).joinToString(" ")
            val shown = label.isNotEmpty() || node.isCheckable || node.className == "android.webkit.WebView"
            if (shown) {
                left--
                appendLine("$indent${node.className?.toString()?.substringAfterLast('.')} \"$label\" ${Rect().also(node::getBoundsInScreen).toShortString()} $flags")
            }
            for (index in 0 until node.childCount) node.getChild(index)?.let { visit(it, if (shown) "$indent " else indent) }
        }
        uiAutomation.windows.forEach { window ->
            val root = window.root ?: return@forEach
            if (root.packageName == "com.android.systemui") return@forEach
            appendLine("window ${root.packageName}")
            visit(root, " ")
        }
        appendLine(runCatching { Pixels.dataUrl() }.getOrElse { it.toString() })
    }

    // Acting

    protected fun scroll(direction: Direction, percent: Float = 0.6f) {
        val web = device.wait(Until.findObject(By.clazz("android.webkit.WebView")), 10_000)
        assertNotNull("no WebView to scroll", web)
        web.apply { setGestureMargin(width / 6) }.scroll(direction, percent)
    }

    protected fun reveal(label: String) {
        repeat(8) {
            if (find(label, 1_000) != null) return
            scroll(Direction.DOWN, 0.4f)
        }
        fail("not found while scrolling: $label")
    }

    /**
     * `click()` lifts the finger only after the app has taken it down. On a busy machine that can take longer
     * than a long press, which moves the focus to a row and opens nothing.
     */
    private fun press(target: UiObject2) {
        val (x, y) = target.visibleCenter.run { x.toFloat() to y.toFloat() }
        val down = SystemClock.uptimeMillis()
        for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
            event.source = InputDevice.SOURCE_TOUCHSCREEN
            uiAutomation.injectInputEvent(event, action == MotionEvent.ACTION_UP)
            event.recycle()
        }
    }

    protected fun tap(label: String) {
        var missed = ""
        repeat(8) {
            val target = find(label, if (it == 0) 10_000 else 500)
            if (it == 0 && target == null) missed = " (nodes before scrolling: ${compareNodes()})"
            // The page may redraw between finding a row and pressing it.
            if (runCatching { target!!.visibleBounds.height() > 8 && press(target).let { true } }.getOrDefault(false)) return
            scroll(Direction.DOWN, 0.4f)
        }
        fail("could not tap: $label$missed")
    }

    /** The control itself; its row carries the same label. Chromium reports switches as toggle buttons. */
    protected fun expectSwitch(label: String): UiObject2 {
        val control = Pattern.compile("android\\.widget\\.(Switch|ToggleButton)")
        val found = device.wait(Until.findObject(By.clazz(control).text(label)), 10_000) ?: device.findObject(By.clazz(control).desc(label))
        assertNotNull("no switch: $label", found)
        return found!!
    }

    protected fun openTab(name: String) = tapNative(name) { it.visibleCenter.y > height / 2 }

    protected fun tapNative(text: String, where: (UiObject2) -> Boolean = { true }) {
        // Bars are rebuilt when the keyboard or a screen moves, which can happen between finding and pressing.
        repeat(3) {
            val target = native(text, where = where)
            assertNotNull("no native control: $text", target)
            if (runCatching { press(target!!) }.isSuccess) return
        }
        fail("could not tap: $text")
    }

    protected fun openLab(row: String) {
        openTab("ラボ")
        tap(row)
    }

    protected fun openItem(name: String) {
        tap(name)
        expectTitle(name)
    }

    protected fun tapUp() {
        // Android's own bar has a "Back" too while the keyboard is open, and that one only closes the keyboard.
        val up = device.wait(Until.findObject(By.pkg(APP).desc(Pattern.compile("戻る|Navigate up|Back|上へ移動"))), 5_000)
        assertNotNull("no up button", up)
        press(up)
    }

    /** Edge swipe through the system back gesture. A held drag that returns to the edge cancels it. */
    protected fun swipeBack(cancel: Boolean = false) {
        val y = height / 2
        if (cancel) device.swipe(arrayOf(Point(1, y), Point(width / 4, y), Point(width / 4, y), Point(1, y)), 30)
        else device.swipe(1, y, width * 2 / 3, y, 20)
    }

    /** Fills the focused field. Key events would go through the Japanese keyboard and turn into kana. */
    protected fun type(text: String) {
        val field = device.wait(Until.findObject(By.clazz("android.widget.EditText").focused(true)), 10_000)
        assertNotNull("no focused field", field)
        skipKeyboardIntro()
        field.text = text
    }

    /** Gboard asks for a layout the first time it opens on a device, and covers the page. */
    private fun skipKeyboardIntro() {
        if (keyboardIntroduced) return
        device.wait(Until.findObject(By.pkg(Pattern.compile(".*inputmethod.*")).text("スキップ")), 5_000)?.click()
        keyboardIntroduced = true
    }

    protected fun keyboardShown() = device.executeShellCommand("dumpsys input_method").contains("mInputShown=true")

    protected fun closeKeyboard() {
        eventually("keyboard did not open") { keyboardShown() }
        device.pressBack()
        awaitKeyboardClosed()
    }

    /**
     * What the window of the keyboard covers counts as hidden while it slides away, and now and then a client kept the
     * tab bar that way afterwards.
     */
    protected fun awaitKeyboardClosed() {
        eventually("keyboard did not close") {
            !keyboardShown() && uiAutomation.windows.none { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
        }
        uiAutomation.clearCache()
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
        private var keyboardIntroduced = false
        private var isWarm = false
    }
}
