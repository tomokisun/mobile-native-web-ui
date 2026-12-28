package dev.mnwui.testhost

import android.app.Activity
import android.app.ActivityOptions
import android.app.Instrumentation
import android.app.UiAutomation
import android.content.Intent
import android.content.IntentFilter
import android.app.NotificationManager
import android.graphics.Bitmap
import android.graphics.Rect
import android.graphics.drawable.BitmapDrawable
import android.net.Uri
import android.os.Build
import android.os.Debug
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.service.notification.StatusBarNotification
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.WebView
import android.widget.Button
import android.widget.ImageView
import android.widget.TextView
import androidx.core.content.FileProvider
import androidx.coordinatorlayout.widget.CoordinatorLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.children
import androidx.core.view.doOnAttach
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.espresso.Espresso
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleCallback
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.google.android.material.appbar.MaterialToolbar
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.navigation.NavigationBarView
import com.google.android.material.navigationrail.NavigationRailView
import com.google.android.material.progressindicator.CircularProgressIndicator
import dev.mnwui.shell.ScreenPhase
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellStatus
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.UUID
import java.lang.ref.WeakReference
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import shark.AndroidObjectInspectors
import shark.AndroidReferenceMatchers
import shark.FilteringLeakingObjectFinder
import shark.HeapAnalysis
import shark.HeapAnalysisSuccess
import shark.HeapAnalyzer
import shark.OnAnalysisProgressListener

/** Drives the real shell and WebViews with the bundle in integration/web. */
@RunWith(AndroidJUnit4::class)
class ShellTest {
    private lateinit var scenario: ActivityScenario<MainActivity>
    /** An activity the scenario does not know, because a notification started it. */
    private var startedByTap: MainActivity? = null

    @Before
    fun start() {
        assumeTrue("the WebView is new enough", canRunPages())
        scenario = ActivityScenario.launch(MainActivity::class.java)
        waitFor("first screen") { status().screens.first().phase == ScreenPhase.Ready }
    }

    @After
    fun stop() {
        InstrumentationRegistry.getInstrumentation().setInTouchMode(true)
        // The device would keep it for the next test.
        if (startedByTap == null) runCatching { onMain { it.shell.setLocale(null) } }
        startedByTap?.let { activity -> InstrumentationRegistry.getInstrumentation().runOnMainSync(activity::finish) }
        if (::scenario.isInitialized) scenario.close()
    }

    // region Helpers

    /**
     * Lets the main thread finish what it has to do first, but not for longer: `ActivityScenario.onActivity` waits forever
     * while a spinner turns on a device that draws slower than its display.
     */
    private fun <T> onMain(block: (MainActivity) -> T): T {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val idle = CountDownLatch(1)
        instrumentation.waitForIdle(idle::countDown)
        idle.await(500, TimeUnit.MILLISECONDS)
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching { block(startedByTap ?: activity()) } }
        return result!!.getOrThrow()
    }

    private fun activity(): MainActivity {
        val monitor = ActivityLifecycleMonitorRegistry.getInstance()
        return Stage.entries.filter { it != Stage.DESTROYED }.flatMap(monitor::getActivitiesInStage).filterIsInstance<MainActivity>().last()
    }

    private fun status(): ShellStatus = onMain { it.shell.status }

    private fun waitFor(what: String, timeoutMs: Long = 30_000, condition: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            if (condition()) return
            SystemClock.sleep(30)
        }
        val state = runCatching { "${status()}\n" + onMain { activity -> activity.metrics.takeLast(12).joinToString("\n") { "${it.name} ${it.fields}" } } }
        throw AssertionError("timed out: $what\n${state.getOrElse { "no activity" }}")
    }

    private fun waitVisible(url: String) = waitFor("visible $url") {
        val visible = status().screens.lastOrNull { it.isVisible }
        visible?.url == url && visible.phase == ScreenPhase.Ready && onMain { settled(it.shell.view) }
    }

    private fun settled(view: View): Boolean =
        view.alpha == 1f && view.translationX == 0f && (view !is ViewGroup || view is WebView || view.children.all { !it.isShown || it.javaClass.name.startsWith("com.google") || settledOrScrim(it) })

    private fun settledOrScrim(view: View) = view !is ViewGroup || settled(view)

    private fun findAll(view: View, match: (View) -> Boolean): List<View> =
        (if (match(view)) listOf(view) else emptyList()) + ((view as? ViewGroup)?.children?.flatMap { findAll(it, match) }?.toList() ?: emptyList())

    private fun tabBarShown() = onMain { activity -> findAll(activity.shell.view) { it is BottomNavigationView && it.isShown }.isNotEmpty() }

    /** The WebView of the visible screen is the last one shown outside the parking layer. */
    private fun webView(activity: MainActivity): WebView =
        (activity.shell.view.children.drop(1).flatMap { findAll(it) { view -> view is WebView && view.isShown } }.last()) as WebView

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

    private fun text(selector: String) = js("return document.querySelector('$selector')?.textContent ?? null") as String?

    private fun tap(label: String) = assertEquals(
        "no button $label", true,
        js("const b = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('$label')); b?.click(); return !!b"),
    )

    private fun open(path: String) = onMain { it.shell.open(Uri.parse("app://$path")) }

    private val manager get() = InstrumentationRegistry.getInstrumentation().targetContext.getSystemService(NotificationManager::class.java)

    private fun allowNotifications() {
        // Before Android 13 nobody has to allow them.
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().uiAutomation
                .grantRuntimePermission("dev.mnwui.testhost", "android.permission.POST_NOTIFICATIONS")
        }
        manager.cancelAll()
    }

    private fun shell(command: String): String =
        ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(command))
            .use { it.readBytes().decodeToString() }

    /** What Google Play services sends to the app when a message arrives. Only root may stand in for it. */
    private fun sendPush(title: String, url: String): StatusBarNotification {
        val sent = shell(
            "su 0 am broadcast -n dev.mnwui.testhost/com.google.firebase.iid.FirebaseInstanceIdReceiver -a com.google.android.c2dm.intent.RECEIVE " +
                "--es google.message_id ${UUID.randomUUID()} --es gcm.n.e 1 --es gcm.notification.title $title --es gcm.notification.body body --es url $url",
        )
        waitFor("notification $title: $sent") { shown(title) != null }
        return shown(title)!!
    }

    /** What a tap does. Since Android 14 an app in the background, like this test, has to say that it may open the activity. */
    private fun tapNotification(title: String) {
        val options = ActivityOptions.makeBasic()
        if (Build.VERSION.SDK_INT >= 34) options.pendingIntentBackgroundActivityStartMode = ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        shown(title)!!.notification.contentIntent.send(context, 0, null, null, null, null, options.toBundle())
    }

    private fun shown(title: String) = manager.activeNotifications.firstOrNull { it.notification.extras.getString("android.title") == title }

    private fun waitText(vararg parts: String) {
        waitFor("text ${parts.toList()}") { text("#notification")?.let { shown -> parts.all { it in shown } } == true }
    }

    private fun toolbar(activity: MainActivity) =
        findAll(activity.shell.view) { it is MaterialToolbar && it.isShown }.last() as MaterialToolbar

    /** The page fits its view, its pixels are on the screen and TalkBack can read it. */
    private fun assertDrawn(label: String) {
        SystemClock.sleep(1_000)
        js("window.frames_ = 0; const step = () => { window.frames_++; requestAnimationFrame(step); }; step()")
        SystemClock.sleep(500)
        val web = onMain { webView(it) }
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val location = IntArray(2).also { onMain { _ -> web.getLocationOnScreen(it) } }
        val screen = automation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
        val colors = colors(screen, web, location)
        val space = onMain { activity -> findAll(activity.shell.view) { it is SwipeRefreshLayout && it.isShown }.last().height }
        val state = "frames ${js("return window.frames_")}, page ${js("return innerWidth + 'x' + innerHeight + '@' + devicePixelRatio")}, " +
            "view ${web.width}x${web.height} at ${location[1]} of $space, colors $colors"
        val metrics = onMain { activity -> activity.metrics.takeLast(12).joinToString("\n") { "${it.name} ${it.fields}" } }
        val height = (js("return innerHeight * devicePixelRatio") as Number).toDouble()
        assertTrue("$state\n$metrics", web.height == space && colors > 3 && kotlin.math.abs(height - web.height) < 4)
        assertReadable(label, state)
    }

    /** Chromium builds the accessibility tree in the background, some time after it is first asked for. */
    private fun assertReadable(label: String, state: String) {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val deadline = SystemClock.uptimeMillis() + 10_000
        while (!readable(automation.rootInActiveWindow, label)) {
            if (SystemClock.uptimeMillis() > deadline) {
                val seen = outline(automation.rootInActiveWindow)
                throw AssertionError("TalkBack cannot read the page: ${whyUnreadable(label)}.\n$state\n$seen")
            }
            SystemClock.sleep(50)
        }
    }

    /** Chromium's tree has a hole, or it is whole and the reader's copy of it is old. */
    private fun whyUnreadable(label: String): String {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        // This also empties the copy, on every version.
        automation.serviceInfo = automation.serviceInfo
        return if (readable(automation.rootInActiveWindow, label)) "the copy was old" else "the tree has a hole"
    }

    /** Scrolls while the shell makes Chromium report its tree again. */
    @Test
    fun longListIsAlwaysReadable() = repeat(3) {
        scenario.close()
        start()
        open("/items/5")
        waitVisible("/items/5")
        assertReadable("メモ", "")
        js(
            "const row = [...document.querySelectorAll('.mnwui-row-item')].find((r) => r.textContent === '行 39');" +
                "for (let i = 100; i < 160; i++) { const copy = row.cloneNode(true); copy.querySelector('.mnwui-row-title').textContent = '足した行 ' + i; row.parentElement.append(copy); }",
        )
        for (top in 200..5_000 step 400) {
            js("window.scrollTo(0, $top)")
            SystemClock.sleep(600)
            val row = js("return document.elementFromPoint(innerWidth / 4, innerHeight / 2).closest('.mnwui-row-item')?.textContent ?? ''") as String
            if ("行 " in row) assertReadable(row, "at $top")
        }
    }

    private fun colors(screen: Bitmap, web: WebView, location: IntArray): Int =
        (0 until minOf(web.height, screen.height - location[1]) step 7).flatMap { y -> (40 until web.width step 11).map { x -> screen.getPixel(location[0] + x, location[1] + y) } }.toSet().size

    private fun outline(node: AccessibilityNodeInfo?, depth: Int = 0): String =
        if (node == null) "" else "${" ".repeat(depth)}${node.className} ${node.text ?: ""} ${node.contentDescription ?: ""} ${node.extras.getCharSequence("AccessibilityNodeInfo.chromeRole") ?: ""} ${node.isVisibleToUser}\n" +
            (0 until node.childCount).joinToString("") { outline(node.getChild(it), depth + 1) }

    private fun readable(node: AccessibilityNodeInfo?, label: String): Boolean = find(node, label) != null

    private fun find(node: AccessibilityNodeInfo?, label: String): AccessibilityNodeInfo? =
        if (node == null || node.text?.contains(label) == true || node.contentDescription?.contains(label) == true) node
        else (0 until node.childCount).firstNotNullOfOrNull { find(node.getChild(it), label) }

    private fun screenshot(name: String) {
        SystemClock.sleep(300)
        val bitmap = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot() ?: return
        val directory = InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir("screenshots")
        File(directory, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // endregion

    @Test
    fun pushKeepsTheScreenBelowAliveAndHibernatesDeeperOnes() {
        screenshot("home")
        tap("アイテム 3")
        waitVisible("/items/3")
        assertEquals("アイテム 3", onMain { toolbar(it).title })
        assertEquals(2, status().liveWebViews)
        screenshot("item")

        js("document.querySelector('[name=memo]').value = 'hello'; window.scrollTo(0, 300)")
        SystemClock.sleep(200)
        tap("次へ")
        waitVisible("/items/31")
        tap("次へ")
        waitVisible("/items/311")
        waitFor("hibernation") { status().hibernatedScreens == 2 }
        assertEquals(2, status().liveWebViews)

        Espresso.pressBack()
        waitVisible("/items/31")
        waitFor("restored below") { status().screens.first { it.url == "/items/3" }.phase == ScreenPhase.Ready }
        Espresso.pressBack()
        waitVisible("/items/3")
        assertEquals("hello", js("return document.querySelector('[name=memo]').value"))
        assertEquals(300.0, (js("return window.scrollY") as Number).toDouble(), 3.0)
        val log = text("#log")
        assertTrue("$log", log?.startsWith("appear focus blur disappear") == true)
    }

    /** Pictures of pages that hibernated. */
    private fun pictures(activity: MainActivity): List<ImageView> = findAll(activity.shell.view) { view ->
        ((view as? ImageView)?.drawable as? BitmapDrawable)?.bitmap?.let { it.width > activity.shell.view.width / 2 } == true
    }.map { it as ImageView }

    @Test
    fun aHibernatedScreenShowsHowItLookedUntilItIsDrawn() {
        tap("アイテム 3")
        waitVisible("/items/3")
        tap("次へ")
        waitVisible("/items/31")
        tap("次へ")
        waitVisible("/items/311")
        waitFor("hibernation") { status().hibernatedScreens == 2 }
        // At full size each takes 10 MB, so not while nobody can see it.
        waitFor("compressed pictures") { onMain { pictures(it).isEmpty() } }

        // Without a spare it takes a while until the page is there. The screen below hibernates too.
        onMain { it.shell.debug!!.simulateMemoryWarning() }
        waitFor("hibernation of the screen below") { status().liveWebViews == 1 }
        var colours = 0
        onMain { activity ->
            val others = pictures(activity).toSet()
            activity.shell.view.viewTreeObserver.addOnPreDrawListener {
                (pictures(activity) - others).firstOrNull { it.isShown }?.let { view ->
                    val bitmap = (view.drawable as BitmapDrawable).bitmap
                    val seen = (0 until bitmap.height step 7).flatMap { y -> (0 until bitmap.width step 7).map { x -> bitmap.getPixel(x, y) } }
                    colours = maxOf(colours, seen.distinct().size)
                }
                true
            }
            val bar = findAll(activity.shell.view) { it is BottomNavigationView }.single() as BottomNavigationView
            bar.selectedItemId = bar.selectedItemId
        }
        waitVisible("/")
        assertTrue("$colours colours", colours > 20)
        waitFor("the page in place of its picture") { onMain { pictures(it).isEmpty() } }
    }

    @Test
    fun aFingerOnALinkDrawsItsScreen() {
        fun renders(url: String) = onMain { activity -> activity.metrics.count { it.name == "screen.render" && it.fields["url"] == url } }
        fun press(label: String) = js(
            "[...document.querySelectorAll('button')].find((b) => b.textContent.includes('$label')).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))",
        )
        waitFor("a spare") { status().warmSpareWebViews > 0 }
        val before = status().screens.size
        // A slow emulator can take longer to draw it than the second the screen is kept.
        var pressedAt = 0L
        waitFor("a screen drawn ahead") {
            if (SystemClock.uptimeMillis() - pressedAt > 2_000) {
                press("アイテム 27")
                pressedAt = SystemClock.uptimeMillis()
            }
            renders("/items/27") == 1
        }
        assertEquals(before, status().screens.size)
        // Nothing opens it, so another link gets its own screen later.
        SystemClock.sleep(1_500)
        waitFor("a spare") { status().warmSpareWebViews > 0 }
        press("アイテム 28")
        // Within the page, because the screen is only kept for a second.
        js("setTimeout(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('アイテム 28')).click(), 90)")
        waitVisible("/items/28")
        assertEquals(1, renders("/items/28"))
        assertEquals(before + 1, status().screens.size)
        assertEquals(true, onMain { activity -> activity.metrics.last { it.name == "push" } }.fields["ahead"])
    }

    /** On a slow device the page hears of the second tap after the first one's screen has arrived. */
    @Test
    fun theSecondOfTwoFastTapsOpensNothing() {
        js(
            """
            const push = (id, tappedAt) => window.mnwuiBridge.postMessage(JSON.stringify({
                v: 1, kind: 'call', id, module: 'navigation', method: 'push', params: { url: '/items/1', tappedAt },
            }));
            push('first', Date.now());
            setTimeout(push, 2500, 'second', Date.now() + 60);
            """,
        )
        waitVisible("/items/1")
        SystemClock.sleep(5_000)
        assertEquals(1, status().screens.count { it.url == "/items/1" })
    }

    /** The first screen is drawn again while the second is still sliding in. */
    @Test
    fun goingBackTwiceKeepsTheScrollPosition() = goBackTwice(withAccessibility = false)

    /** WebViews move between screens in another way while TalkBack is on. */
    @Test
    fun goingBackTwiceKeepsTheScrollPositionWithAccessibility() = goBackTwice(withAccessibility = true)

    private fun goBackTwice(withAccessibility: Boolean) {
        // Tests that use the default automation turn accessibility on for the whole process.
        InstrumentationRegistry.getInstrumentation().getUiAutomation(if (withAccessibility) 0 else UiAutomation.FLAG_DONT_USE_ACCESSIBILITY)
        val accessibility = onMain { it.getSystemService(AccessibilityManager::class.java) }
        // Before Android 15 it is on whenever a test drives the device, also when this test runs alone.
        if (Build.VERSION.SDK_INT < 35 && !withAccessibility) {
            SystemClock.sleep(3_000)
            assumeTrue("accessibility is off", !onMain { accessibility.isEnabled })
        }
        waitFor("accessibility $withAccessibility") { accessibility.isEnabled == withAccessibility }
        for (waits in listOf(true, false, true, false)) {
            scenario.close()
            start()
            tap("アイテム 3")
            waitVisible("/items/3")
            js("window.scrollTo(0, 300)")
            waitFor("scroll") { (js("return window.scrollY") as Number).toInt() in 297..303 }
            tap("次へ")
            waitVisible("/items/31")
            tap("次へ")
            waitVisible("/items/311")
            waitFor("hibernation") { status().hibernatedScreens == 2 }
            waitFor("a spare") { status().warmSpareWebViews > 0 }
            Espresso.pressBack()
            waitVisible("/items/31")
            // The page below is in the window and has a size, whether or not it was when it was drawn.
            if (waits) waitFor("a page below") { onMain { activity -> findAll(activity.shell.view) { it is WebView && it.isShown && it.width > 0 }.size } >= 2 }
            Espresso.pressBack()
            waitVisible("/items/3")
            assertEquals("waits $waits", 300.0, (js("return window.scrollY") as Number).toDouble(), 3.0)
            SystemClock.sleep(500)
            assertEquals("later, waits $waits", 300.0, (js("return window.scrollY") as Number).toDouble(), 3.0)
        }
    }

    @Test
    fun sheetReturnsItsResult() {
        tap("選ぶ")
        waitVisible("/pick")
        SystemClock.sleep(600)
        screenshot("sheet")
        val below = onMain { it.shell.view.getChildAt(1) }
        assertEquals(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS, below.importantForAccessibility)
        tap("b")
        waitVisible("/")
        assertEquals(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO, below.importantForAccessibility)
        waitFor("result") { text("#picked") == "b" }
        assertEquals("b", text("#awaited"))
        assertEquals(2, status().screens.size)
    }

    /** Covered screens stay in the window, where they would still get the keys. */
    @Test
    fun aKeyboardStaysOnTheScreenInView() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.setInTouchMode(false)
        fun focus(label: String) {
            onMain { webView(it).requestFocus() }
            js("[...document.querySelectorAll('button')].find((b) => b.textContent.includes('$label')).focus()")
        }
        fun focused() = js("return document.activeElement.textContent") as String?
        val seen = mutableListOf<String>()
        fun note() { seen += onMain { "${it.currentFocus?.javaClass?.simpleName} touch ${it.shell.view.isInTouchMode}" } }
        fun assertFocusIsOnThePage(where: String) = try {
            waitFor("focus on $where", 10_000) { onMain { it.currentFocus === webView(it) } }
        } catch (error: AssertionError) {
            note()
            throw AssertionError("$where: $seen", error)
        }

        focus("アイテム 3")
        instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
        waitVisible("/items/3")
        assertFocusIsOnThePage("the pushed screen")
        assertTrue(onMain { toolbar(it).children.any { view -> ViewCompat.isAccessibilityHeading(view) } })
        Espresso.pressBack()
        waitVisible("/")
        assertFocusIsOnThePage("the screen below")
        assertEquals("アイテム 3", focused())

        focus("選ぶ")
        instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
        waitVisible("/pick")
        assertFocusIsOnThePage("the sheet")
        val main = onMain { it.shell.view.getChildAt(1) }
        repeat(8) {
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
            note()
            assertTrue("tab $it went behind the sheet: $seen", !onMain { main.hasFocus() })
        }
        Espresso.pressBack()
        waitVisible("/")
        assertFocusIsOnThePage("the screen behind the sheet")
        assertTrue("${focused()}", focused()!!.startsWith("選ぶ"))
    }

    /** The screen that slides away lies over the one that comes back. It is gone when the slower finger goes up. */
    @Test
    fun aTapRightAfterGoingBackReachesTheScreenBelow() {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        for (held in listOf(40L, 250L)) {
            tap("アイテム 3")
            waitVisible("/items/3")
            val place = onMain { activity -> findAll(activity.shell.view) { it is WebView && it.isShown }.first().let { web -> IntArray(2).also(web::getLocationOnScreen) } }
            // Asked for now, because the busy main thread would hold the finger down until the tap is a long press.
            val y = onMain { it.shell.view.height } * 0.7f
            waitFor("a spare") { status().warmSpareWebViews > 0 }
            Espresso.pressBack()
            SystemClock.sleep(60)
            val down = SystemClock.uptimeMillis()
            for ((action, at) in listOf(MotionEvent.ACTION_DOWN to 0L, MotionEvent.ACTION_UP to held)) {
                SystemClock.sleep((down + at - SystemClock.uptimeMillis()).coerceAtLeast(0))
                val event = MotionEvent.obtain(down, down + at, action, place[0] + 300f, y, 0)
                event.source = InputDevice.SOURCE_TOUCHSCREEN
                automation.injectInputEvent(event, true)
                event.recycle()
            }
            waitFor("the next screen, for a finger held for $held ms") {
                status().screens.any { it.isVisible && it.url.startsWith("/items/") && it.phase == ScreenPhase.Ready } && status().screens.none { it.url == "/items/3" }
            }
            Espresso.pressBack()
            waitVisible("/")
        }
    }

    /** Drags a finger, in fractions of the screen. */
    private fun drag(from: Float, to: Float, durationMs: Long = 600) {
        val (width, height) = onMain { it.shell.view.width to it.shell.view.height }
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val start = SystemClock.uptimeMillis()
        // The events carry the times they are meant for, so a slow emulator does not change the speed of the finger.
        fun send(action: Int, afterMs: Long) {
            SystemClock.sleep((start + afterMs - SystemClock.uptimeMillis()).coerceAtLeast(0))
            val y = height * (from + (to - from) * afterMs / durationMs)
            val event = MotionEvent.obtain(start, start + afterMs, action, width / 2f, y, 0)
            event.source = InputDevice.SOURCE_TOUCHSCREEN
            assertTrue("Android took the touch at $afterMs ms", automation.injectInputEvent(event, true))
            event.recycle()
        }
        send(MotionEvent.ACTION_DOWN, 0)
        for (ms in 10 until durationMs step 10) send(MotionEvent.ACTION_MOVE, ms)
        send(MotionEvent.ACTION_UP, durationMs)
    }

    /** States and offsets of the open sheet, for the message of a failed drag. */
    private fun followSheet(): List<String> = onMain { activity ->
        val sheet = findAll(activity.shell.view) { ((it.layoutParams as? CoordinatorLayout.LayoutParams)?.behavior) is BottomSheetBehavior<*> }.last()
        val behavior = BottomSheetBehavior.from(sheet)
        mutableListOf("state ${behavior.state} top ${sheet.top} hideable ${behavior.isHideable}").also { seen ->
            behavior.addBottomSheetCallback(object : BottomSheetBehavior.BottomSheetCallback() {
                override fun onStateChanged(view: View, state: Int) { seen += "state $state top ${view.top}" }
                override fun onSlide(view: View, offset: Float) { seen += "${view.top}" }
            })
        }
    }

    private fun dragToClose(from: Float, to: Float, durationMs: Long = 600) {
        val seen = followSheet()
        drag(from, to, durationMs)
        try {
            waitVisible("/")
        } catch (error: AssertionError) {
            throw AssertionError("dragged from $from to $to: ${onMain { "$seen, height ${it.shell.view.height}" }}\n${error.message}")
        }
    }

    @Test
    fun sheetFollowsTheFingerAndCloses() {
        val top = { onMain { activity ->
            val bar = toolbar(activity)
            (IntArray(2).also(bar::getLocationOnScreen)[1] + bar.height / 2f) / activity.shell.view.height
        } }
        open("/pick")
        waitVisible("/pick")
        SystemClock.sleep(600)
        val medium = top()
        drag(medium + 0.15f, 0.1f)
        SystemClock.sleep(800)
        assertTrue("page drag opens the sheet: $medium to ${top()}", top() < medium - 0.2f)
        dragToClose(top(), 0.9f)
        assertEquals(2, status().screens.size)

        open("/pick")
        waitVisible("/pick")
        SystemClock.sleep(600)
        dragToClose(top() + 0.15f, 0.95f)
        assertEquals(2, status().screens.size)

        open("/pick")
        waitVisible("/pick")
        SystemClock.sleep(600)
        dragToClose(top() + 0.15f, top() + 0.3f, durationMs = 120)
        assertEquals(2, status().screens.size)
    }

    @Test
    fun sheetTakesTheFocusOfTheScreenBelow() {
        open("/items/3")
        waitVisible("/items/3")
        open("/pick")
        waitVisible("/pick")
        tap("b")
        waitVisible("/items/3")
        waitFor("focus again") { text("#log") == "appear focus blur focus" }
    }

    @Test
    fun backGuardAsksTheWeb() {
        open("/edit")
        waitVisible("/edit")
        Espresso.pressBack()
        waitFor("first refusal") { text("#asked") == "1" }
        assertEquals("/edit", status().visibleUrl)
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun slowScreenIsPushedOnTimeout() {
        open("/slow?delay=2500")
        waitVisible("/slow?delay=2500")
        val metrics = onMain { activity -> activity.metrics.filter { it.fields["url"] == "/slow?delay=2500" } }
        assertEquals(listOf("push", "screen.render"), metrics.map { it.name })
        assertEquals("timeout", metrics.first().fields["via"])
        assertEquals("done", text("#slow"))
    }

    @Test
    fun failedScreenCanBeRetried() {
        open("/broken")
        waitFor("failed") { status().screens.last { it.isVisible }.phase == ScreenPhase.Failed }
        SystemClock.sleep(800)
        val failures = onMain { activity -> activity.metrics.filter { it.name == "screen.failed" && it.fields["url"] == "/broken" } }
        assertTrue("loads once: $failures", failures.size == 1)
        screenshot("error")
        onMain { activity ->
            activity.shell.store["fixed"] = true
            findAll(activity.shell.view) { it is com.google.android.material.button.MaterialButton && it.isShown }.last().performClick()
        }
        waitVisible("/broken")
        assertEquals("ok", text("#fixed"))
    }

    @Test
    fun unknownUrlShowsAnErrorScreen() {
        open("/nowhere")
        waitFor("failed") { status().screens.last { it.isVisible }.let { it.url == "/nowhere" && it.phase == ScreenPhase.Failed } }
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun dataAndWritesOutliveTheAppUntilTheUserChanges() {
        fun restart() {
            scenario.close()
            start()
        }
        onMain {
            it.shell.sessionChanged(false)
            it.shell.store["reachable"] = true
        }
        open("/offline")
        waitVisible("/offline")
        tap("書く")
        waitFor("sent") { text("#notes") == "n1" }

        // The app starts again without a connection to the server.
        restart()
        open("/offline")
        waitVisible("/offline")
        assertEquals("n1", text("#notes"))
        tap("書く")
        waitFor("waiting") { text("#waiting") == "n2" }

        // Any screen of the next launch sends what waits.
        restart()
        onMain { it.shell.store["reachable"] = true }
        waitFor("sent by the first screen") { onMain { "n2" in it.shell.store["notes"].toString() } }

        onMain { it.shell.sessionChanged(false) }
        restart()
        open("/offline")
        waitFor("nothing is left") { status().screens.last { it.isVisible }.phase == ScreenPhase.Failed }
    }

    @Test
    fun lostNetworkReachesTheScreensAndItsReturnLoadsFailedOnes() {
        try {
            onMain { it.shell.store["reachable"] = true }
            open("/offline")
            waitVisible("/offline")
            assertEquals("online", text("#online"))
            shell("cmd connectivity airplane-mode enable")
            waitFor("offline") { text("#online") == "offline" }
            onMain {
                it.shell.sessionChanged(false)
                it.shell.store["reachable"] = null
            }
            open("/broken")
            waitFor("error") { status().screens.last { it.isVisible }.phase == ScreenPhase.Failed }
            onMain { it.shell.store["fixed"] = true }
        } finally {
            shell("cmd connectivity airplane-mode disable")
        }
        waitVisible("/broken")
        assertEquals("ok", text("#fixed"))
    }

    @Test
    fun sharedStateReachesLiveScreens() {
        tap("アイテム 1")
        waitVisible("/items/1")
        onMain { it.shell.view.post { toolbar(it).menu.performIdentifierAction(toolbar(it).menu.getItem(0).itemId, 0) } }
        waitFor("own update") { text("#cart") == "1" }
        assertEquals(1, onMain { it.shell.store["cart"] })
        Espresso.pressBack()
        waitVisible("/")
        waitFor("other screen") { text("#cart") == "1" }
    }

    @Test
    fun largeTitleCollapsesWhileScrolling() {
        // Null while the toolbar is empty and the large title shows below it.
        fun barTitle() = onMain { toolbar(it).title?.toString() }
        assertEquals(null, barTitle())
        val top = (js("return document.querySelector('#root').firstElementChild.getBoundingClientRect().top") as Number).toDouble()
        assertTrue("content starts at $top", top > 50)
        js("window.scrollTo(0, 400)")
        waitFor("collapsed") { barTitle() == "ホーム" }
        js("window.scrollTo(0, 0)")
        waitFor("expanded") { barTitle() == null }
    }

    @Test
    fun keyboardTakesThePlaceOfTheTabBar() {
        InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand("settings put secure show_ime_with_hard_keyboard 1").close()
        open("/items/5")
        waitVisible("/items/5")
        val ime = WindowInsetsCompat.Type.ime()
        fun keyboard() = onMain { ViewCompat.getRootWindowInsets(it.shell.view)?.getInsets(ime)?.bottom ?: 0 }
        /** Everything between the end of the page and the bottom of the screen. */
        fun below() = onMain { activity ->
            val web = webView(activity)
            val top = IntArray(2).also(web::getLocationInWindow)[1] - IntArray(2).also(activity.shell.view::getLocationInWindow)[1]
            activity.shell.view.height - top - web.height
        }
        fun expect(what: String, condition: () -> Boolean) = try {
            waitFor(what, 15_000, condition)
        } catch (error: AssertionError) {
            throw AssertionError("$what: keyboard ${keyboard()}, below ${below()}, tab bar ${tabBarShown()}", error)
        }
        val before = below()
        js("document.querySelector('[name=memo]').focus()")
        onMain { activity ->
            webView(activity).requestFocus()
            WindowInsetsControllerCompat(activity.window, webView(activity)).show(ime)
        }
        expect("the page ends where the keyboard starts") { keyboard() > 0 && below() == keyboard() && !tabBarShown() }
        screenshot("keyboard")
        onMain { WindowInsetsControllerCompat(it.window, webView(it)).hide(ime) }
        expect("the tab bar is back") { keyboard() == 0 && below() == before && tabBarShown() }
    }

    /** The focus goes on to the page that comes into view, and the keyboard must not. */
    @Test
    fun theKeyboardClosesWithItsScreen() {
        InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand("settings put secure show_ime_with_hard_keyboard 1").close()
        val ime = WindowInsetsCompat.Type.ime()
        fun isOpen() = onMain { ViewCompat.getRootWindowInsets(it.shell.view)?.isVisible(ime) == true }
        fun type(field: String) {
            js("$field.focus()")
            onMain { activity ->
                webView(activity).requestFocus()
                WindowInsetsControllerCompat(activity.window, webView(activity)).show(ime)
            }
            waitFor("the keyboard for $field", 15_000) { isOpen() }
        }
        // Espresso's back would close the keyboard instead of the screen.
        fun back() = onMain { it.onBackPressedDispatcher.onBackPressed() }

        open("/items/5")
        waitVisible("/items/5")
        type("document.querySelector('[name=memo]')")
        back()
        waitVisible("/")
        waitFor("no keyboard on the screen below", 15_000) { !isOpen() }

        open("/pick")
        waitVisible("/pick")
        type("document.body.appendChild(document.createElement('input'))")
        back()
        waitVisible("/")
        waitFor("no keyboard behind the sheet", 15_000) { !isOpen() }
    }

    @Test
    fun leftButtonShowsItsTitle() {
        open("/settings")
        waitVisible("/settings")
        val button = onMain { activity -> findAll(activity.shell.view) { it is Button && it.isShown && it.text.toString() == "編集" }.single() }
        onMain { button.performClick() }
        waitFor("press") { js("return document.querySelector('[role=switch]').checked") == true }
    }

    @Test
    fun tabBarFollowsTheScreenInView() {
        assertTrue("at first", tabBarShown())
        open("/sticky")
        waitVisible("/sticky")
        assertFalse("over a screen that hides it", tabBarShown())
        Espresso.pressBack()
        waitVisible("/")
        assertTrue("after going back", tabBarShown())
    }

    @Test
    fun replaceKeepsTheStackDepth() {
        tap("アイテム 1")
        waitVisible("/items/1")
        tap("差し替え")
        waitVisible("/items/999")
        assertEquals(3, status().screens.size)
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun backDuringAPushIsNotLost() {
        tap("アイテム 5")
        waitFor("the push") { status().screens.last { it.isVisible }.url == "/items/5" }
        onMain { it.onBackPressedDispatcher.onBackPressed() }
        waitVisible("/")
        assertEquals(2, status().screens.size)
    }

    @Test
    fun aNewTabIsDrawnWhenItAppears() {
        waitFor("a warm spare") { status().warmSpareWebViews > 0 }
        SystemClock.sleep(500)
        onMain { activity -> (findAll(activity.shell.view) { it is BottomNavigationView }.single() as BottomNavigationView).selectedItemId = 2 }
        waitFor("the tab") { status().screens.last { it.isVisible }.url == "/settings" }
        val screen = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
        val web = onMain { webView(it) }
        val location = IntArray(2).also { onMain { _ -> web.getLocationOnScreen(it) } }
        assertTrue("colors ${colors(screen, web, location)}", colors(screen, web, location) > 3)
        waitVisible("/settings")
    }

    @Test
    fun tabsAreDrawnOnFirstSelection() {
        assertEquals(listOf(ScreenPhase.Ready, ScreenPhase.Idle), status().screens.map { it.phase })
        open("/settings")
        waitVisible("/settings")
        screenshot("settings")
        tap("このアプリについて")
        waitFor("native screen") { status().screens.last { it.isVisible }.phase == ScreenPhase.Native }
        Espresso.pressBack()
        waitVisible("/settings")
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun killedRendererComesBackWithItsState() {
        tap("アイテム 5")
        waitVisible("/items/5")
        js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        SystemClock.sleep(500)
        onMain { it.shell.debug!!.killVisibleWebView() }
        waitFor("a crash") { onMain { activity -> activity.metrics.any { it.name == "screen.recover" } } }
        waitVisible("/items/5")
        assertEquals("kept", js("return document.querySelector('[name=memo]').value"))
    }

    @Test
    fun screenIsDrawnWhenTheRendererEndsWhileItsPageLoads() {
        onMain { activity ->
            activity.shell.debug!!.simulateMemoryWarning()
            val others = findAll(activity.shell.view) { it is WebView }
            activity.shell.open(Uri.parse("app:///items/5"))
            fun killTheNextPage() {
                val page = findAll(activity.shell.view) { it is WebView && it !in others }.firstOrNull() as WebView?
                if (page == null) activity.shell.view.post(::killTheNextPage) else page.webViewRenderProcess!!.terminate()
            }
            killTheNextPage()
        }
        // The page of a screen names its route here, and one that is still loading has no screen.
        waitFor("a crash of the new page") { onMain { activity -> activity.metrics.any { it.name == "webview.terminated" && "url" !in it.fields } } }
        waitVisible("/items/5")
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun leavingTheAppReportsWhatHappenedWithoutPersonalData() {
        open("/items/secret-7")
        waitVisible("/items/secret-7")
        tap("例外")
        waitFor("the error") { onMain { activity -> activity.metrics.any { it.name == "runtime.error" } } }
        scenario.moveToState(Lifecycle.State.CREATED)
        waitFor("a report") { onMain { it.reports.isNotEmpty() } }

        val report = onMain { it.reports.single() }
        val push = report.timings.single { it.name == "mnwui.push.duration" }
        assertEquals("/items/:id", push.attributes["route"])
        assertEquals("true", report.timings.single { it.name == "mnwui.launch.duration" }.attributes["ok"])
        val error = report.errors.single()
        assertEquals("RangeError at /items/:id", "${error.type} at ${error.route}")
        assertTrue("${error.stack}", error.stack.first().contains(Regex("""\(assets/.+\.js:\d+:\d+\)""")))
        assertEquals("dev.mnwui.testhost", report.resource["service.name"])
        val attributes = report.timings.map { it.attributes } + report.counts.map { it.attributes }
        assertTrue("$attributes $error", "secret" !in "$attributes ${error.stack} ${error.message}")
    }

    @Test
    fun reloadedPageComesBackWithItsState() {
        tap("アイテム 5")
        waitVisible("/items/5")
        js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        SystemClock.sleep(500)
        js("setTimeout(() => location.reload())")
        waitFor("recovery") { onMain { activity -> activity.metrics.any { it.name == "screen.recover" } } }
        waitVisible("/items/5")
        assertEquals("kept", js("return document.querySelector('[name=memo]').value"))
    }

    /** Links and forms that the runtime knows nothing about, as a library may bring them. */
    @Test
    fun plainLinksAndFormsKeepTheRuntime() {
        val add = "const at = document.querySelector('#root');"
        js("$add at.insertAdjacentHTML('beforeend', '<form><input name=q><button>send</button></form>'); at.querySelector('form button').click()")
        SystemClock.sleep(1_000)
        assertEquals("the form replaced the page", "0", text("#cart"))
        js("$add at.insertAdjacentHTML('beforeend', '<a id=odd href=\"nobody:opens-this\">odd</a>'); at.querySelector('#odd').click()")
        SystemClock.sleep(500)
        js("$add at.insertAdjacentHTML('beforeend', '<a id=plain href=\"/items/7?from=link\">7</a>'); at.querySelector('#plain').click()")
        waitVisible("/items/7?from=link")
        assertEquals("アイテム 7", onMain { toolbar(it).title?.toString() })
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun formsCannotTakeThePageElsewhere() {
        js("document.body.insertAdjacentHTML('beforeend', '<form id=out method=post action=\"https://example.com/\"><input name=q></form>'); document.querySelector('#out').submit()")
        SystemClock.sleep(2_000)
        assertEquals("https://app.mnwui.invalid", js("return location.origin"))
        assertEquals("0", text("#cart"))
        assertEquals(emptyList<String>(), onMain { activity -> activity.metrics.map { it.name }.filter { it == "screen.recover" || it == "screen.failed" } })
    }

    @Test
    fun deepLinksAlwaysBecomeRoutes() {
        val routes = mapOf(
            "app://items/1?a=b" to "/items/1?a=b", "app:///items/1" to "/items/1", "app:" to "/", "https://example.com" to "/",
            "https://example.com//evil.example/x" to "/evil.example/x", "app:////evil.example" to "/evil.example",
            "app:items" to "/", "app:items?a=b" to "/?a=b", "app:https://evil.example/" to "/",
        )
        for ((url, route) in routes) assertEquals(url, route, Shell.routeFrom(Uri.parse(url)))
    }

    /** The page is busy when its screen closes, so everything it does with the shell comes after that. */
    @Test
    fun aClosingPageStillChangesDataButOpensNothing() {
        tap("アイテム 1")
        waitVisible("/items/1")
        val script = """
            const port = window.mnwuiBridge, receive = port.onmessage;
            const call = (id, module, method, params) => port.postMessage(JSON.stringify({ v: 1, kind: 'call', id, module, method, params }));
            port.onmessage = (event) => {
                const { id, error } = JSON.parse(event.data);
                if (id === 'first') call('push', 'navigation', 'push', { url: '/about' });
                else if (id === 'push') call('last', 'store', 'set', { key: 'last', value: error?.code ?? 'opened' });
                else receive(event);
            };
            const end = performance.now() + 700;
            while (performance.now() < end);
            call('first', 'store', 'set', { key: 'last', value: 'first' });
        """
        onMain {
            webView(it).evaluateJavascript("setTimeout(() => { $script })", null)
            it.onBackPressedDispatcher.onBackPressed()
        }
        waitFor("the last change") { onMain { it.shell.store["last"] } !in listOf(null, "first") }
        assertEquals("screen_closed", onMain { it.shell.store["last"] })
        waitVisible("/")
    }

    /** The screen asked for its data as the user who has left since. */
    @Test
    fun dataOfTheLastUserIsNotShared() {
        val share = { hash: String -> call("store", "setQuery", "{ hash: '$hash', data: '1', updatedAt: 1 }") }
        val isShared = { hash: String -> onMain { it.shell.store.query(hash) != null } }
        assertEquals("ok", share("before"))
        assertTrue(isShared("before"))
        open("/slow?delay=hold")
        waitFor("the push of the slow screen") { status().screens.last { it.isVisible }.url == "/slow?delay=hold" }
        onMain { it.shell.sessionChanged(loggedIn = true) }
        assertFalse(isShared("before"))
        assertEquals("ok", share("late"))
        assertEquals(ScreenPhase.Loading, status().screens.last { it.isVisible }.phase)
        assertFalse(isShared("late"))
        assertEquals("session_changed", call("outbox", "add", "{ id: 'late', name: 'note', data: '1', createdAt: 1 }"))
        js("window.released = true")
        waitVisible("/slow?delay=hold")
        assertEquals("ok", share("after"))
        assertTrue(isShared("after"))
    }

    /** Sends a call as the page would and returns `ok` or the code of the error. */
    private fun call(module: String, method: String, params: String = "{}"): Any? {
        js(
            """
            const port = window.mnwuiBridge, receive = window.receive_ ??= port.onmessage;
            window.answer = undefined;
            port.onmessage = (event) => {
                const { id, ok, error } = JSON.parse(event.data);
                if (id === 'test') { window.answer = ok ? 'ok' : error.code; window.value = JSON.parse(event.data).value; } else receive(event);
            };
            port.postMessage(JSON.stringify({ v: 1, kind: 'call', id: 'test', module: '$module', method: '$method', params: $params }));
            """,
        )
        waitFor("$module.$method answers", 10_000) { js("return window.answer ?? null") != null }
        return js("return window.answer")
    }

    @Test
    fun theWebAlwaysGetsAnAnswer() {
        assertEquals("ok", call("session", "getAccessToken"))
        onMain { it.token = { withTimeout(50) { awaitCancellation() } } }
        assertEquals("native_error", call("session", "getAccessToken"))
        assertEquals("ok", call("ui", "menu", "{ items: [], anchor: { x: 0, y: 0, width: 40, height: 40 } }"))
        assertEquals("bad_params", call("device", "pickImage", "{ source: 'library', maxSize: 0 }"))
        assertEquals("unavailable", call("app", "openExternal", "{ url: 'nobody:opens-this' }"))
        assertEquals("unavailable", call("app", "openExternal", "{ url: 'file:///data/a.txt' }"))
    }

    @Test
    fun tabShowsItsBadge() {
        fun badge() = onMain { activity ->
            (findAll(activity.shell.view) { it is BottomNavigationView }.single() as BottomNavigationView).getBadge(2)?.let { if (it.hasNumber()) "${it.number}" else it.text }
        }
        assertEquals("ok", call("navigation", "setTabBadge", "{ id: 'settings', text: '3' }"))
        assertEquals("3", badge())
        assertEquals("ok", call("navigation", "setTabBadge", "{ id: 'settings', text: 'new' }"))
        assertEquals("new", badge())
        assertEquals("ok", call("navigation", "setTabBadge", "{ id: 'settings' }"))
        assertEquals(null, badge())
        assertEquals("bad_params", call("navigation", "setTabBadge", "{ id: 'nowhere', text: '1' }"))
    }

    @Test
    fun memoryWarningKeepsOnlyTheVisibleScreen() {
        tap("アイテム 5")
        waitVisible("/items/5")
        onMain { it.shell.debug!!.simulateMemoryWarning() }
        assertEquals(0, status().spareWebViews)
        waitFor("hibernation") { status().liveWebViews == 1 }
        Espresso.pressBack()
        waitVisible("/")
        assertDrawn("アイテム 3")
    }

    /** The tree came out empty about once in twelve restores. */
    @Test
    fun restoredPageIsAlwaysReadable() = repeat(5) {
        scenario.close()
        start()
        memoryWarningKeepsOnlyTheVisibleScreen()
    }

    @Test
    fun theAppsOwnModuleAnswersAndSendsEvents() {
        open("/settings")
        waitVisible("/settings")
        tap("独自機能")
        waitFor("answers") { text("#probed") == "true | 3 | /settings | メモ | probe_failed: as asked" }
        waitFor("events") { text("#ticks") == "123" }

        // An event for everyone also reaches a screen in another tab.
        open("/")
        waitVisible("/")
        onMain { it.shell.send(ProbeEvents.tick(Tick(4, ""))) }
        open("/settings")
        waitVisible("/settings")
        waitFor("events for every screen") { text("#ticks") == "1234" }

        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val answer = Instrumentation.ActivityResult(Activity.RESULT_OK, Intent().putExtra("text", "answered"))
        val monitor = instrumentation.addMonitor(IntentFilter(Probe.ACTION_ASK), answer, true)
        try {
            assertEquals("ok", call("probe", "ask"))
        } finally {
            instrumentation.removeMonitor(monitor)
        }
    }

    /** Answers the next activity for [action] in place of the app it would open. */
    private fun answering(action: String, data: Uri?, block: () -> Unit) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val monitor = object : Instrumentation.ActivityMonitor() {
            override fun onStartActivity(intent: Intent) =
                if (intent.action == action) Instrumentation.ActivityResult(Activity.RESULT_OK, Intent().setData(data)) else null
        }
        instrumentation.addMonitor(monitor)
        try {
            block()
        } finally {
            instrumentation.removeMonitor(monitor)
        }
    }

    @Test
    fun filesGoBothWays() {
        val uri = onMain {
            val file = File(it.cacheDir, "mnwui-files/報告.txt").apply { writeText("picked") }
            FileProvider.getUriForFile(it, "${it.packageName}.mnwui.files", file)
        }
        answering(Intent.ACTION_OPEN_DOCUMENT, uri) { assertEquals("ok", call("files", "pick", "{ types: ['text/plain'] }")) }
        assertEquals("報告.txt|text/plain|6", js("const f = window.value.files[0]; return [f.name, f.type, f.size].join('|')"))
        js("fetch(window.value.files[0].url).then((r) => r.text()).then((t) => { window.loaded = t; })")
        waitFor("the picked file", 10_000) { js("return window.loaded ?? null") == "picked" }

        answering(Intent.ACTION_CREATE_DOCUMENT, uri) {
            assertEquals("ok", call("files", "save", "{ name: 'a.txt', type: 'text/plain', data: btoa('new') }"))
        }
        assertEquals("new", onMain { it.contentResolver.openInputStream(uri)!!.use { input -> input.reader().readText() } })
        answering(Intent.ACTION_CHOOSER, null) {
            assertEquals("ok", call("files", "share", "{ name: 'a.txt', type: 'text/plain', data: btoa('shared') }"))
        }
        assertEquals("bad_params", call("files", "save", "{ name: 'a.txt', type: 'text/plain', url: '/index.html' }"))
        assertEquals("bad_params", call("files", "save", "{ name: '..', type: 'text/plain', data: '' }"))
    }

    @Test
    fun organizerOpensTheSystemsScreens() {
        answering(Intent.ACTION_PICK, null) { assertEquals("ok", call("contacts", "pick", "{ field: 'phone' }")) }
        assertEquals(false, js("return 'contact' in window.value"))
        answering(Intent.ACTION_INSERT, null) { assertEquals("ok", call("calendar", "addEvent", "{ title: 'a', start: Date.now() }")) }
        assertEquals("bad_params", call("calendar", "addEvent", "{ title: 'a', start: 2, end: 1 }"))
    }

    @Test
    fun clipboardAndDisplay() {
        fun awake() = onMain { activity -> findAll(activity.shell.view) { it.keepScreenOn && it.isShown }.isNotEmpty() }
        assertEquals("ok", call("clipboard", "write", "{ text: 'copied' }"))
        assertEquals("ok", call("clipboard", "read"))
        assertEquals("copied", js("return window.value.text"))
        assertEquals("ok", call("display", "keepAwake", "{ enabled: true }"))
        assertTrue(awake())
        open("/items/3")
        waitVisible("/items/3")
        waitFor("a covered screen lets the display sleep", 10_000) { !awake() }
        Espresso.pressBack()
        waitVisible("/")
        assertTrue(awake())
        assertEquals("ok", call("display", "keepAwake", "{ enabled: false }"))
        assertTrue(!awake())
    }

    @Test
    fun browserDialogsAreNative() {
        val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        fun ask(script: String, button: String, expected: String) {
            js("window.said = undefined; setTimeout(() => { window.said = String($script); })")
            val found = device.wait(Until.findObject(By.res("android:id/$button")), 10_000)
            assertNotNull("no dialog for $script", found)
            if (script == "prompt('c', 'd')") screenshot("prompt")
            found.click()
            waitFor("answer of $script", 10_000) { js("return window.said ?? null") != null }
            assertEquals(expected, js("return window.said"))
        }
        ask("alert('a')", "button1", "undefined")
        ask("confirm('b')", "button1", "true")
        ask("confirm('b')", "button2", "false")
        ask("prompt('c', 'd')", "button1", "d")
    }

    @Test
    fun fileInputsReadWhatTheUserPicks() {
        val picked = onMain {
            val file = File(it.cacheDir, "mnwui-files/picked.txt").apply { writeText("picked") }
            Intent().setData(FileProvider.getUriForFile(it, "${it.packageName}.mnwui.files", file))
        }
        val monitor = InstrumentationRegistry.getInstrumentation().addMonitor(
            IntentFilter(Intent.ACTION_CHOOSER), Instrumentation.ActivityResult(Activity.RESULT_OK, picked), true,
        )
        try {
            js(
                """
                document.querySelector('#root').insertAdjacentHTML('beforeend', '<input type="file" id="file" accept=".txt" style="position:fixed;top:40%;left:0;width:100%;height:80px;z-index:9">');
                document.querySelector('#file').onchange = async (e) => { window.said = await e.target.files[0].text(); };
                """,
            )
            SystemClock.sleep(500)
            // Browsers only open files for a real tap.
            val web = onMain { webView(it) }
            val location = IntArray(2).also { onMain { _ -> web.getLocationOnScreen(it) } }
            val y = (js("return document.querySelector('#file').getBoundingClientRect().y + 40") as Number).toDouble() * (js("return devicePixelRatio") as Number).toDouble()
            UiDevice.getInstance(InstrumentationRegistry.getInstrumentation()).click(location[0] + 100, location[1] + y.toInt())
            waitFor("the file", 10_000) { js("return window.said ?? null") != null }
            assertEquals("picked", js("return window.said"))
        } finally {
            InstrumentationRegistry.getInstrumentation().removeMonitor(monitor)
        }
    }

    /** Players read media in parts, and seek only when the server can answer for a part. */
    @Test
    fun mediaInTheBundleCanSeek() {
        js(
            """
                const audio = window.audio = new Audio('/tone.wav');
                audio.onloadedmetadata = () => { audio.currentTime = 1.5; };
                audio.onseeked = () => { window.heard = audio.currentTime + '/' + audio.duration; };
                audio.onerror = () => { window.heard = 'error ' + audio.error.message; };
                audio.preload = 'auto'; audio.load();
                fetch('/tone.wav', { headers: { Range: 'bytes=0-3' } }).then(async (r) => { window.part = r.status + ' ' + r.headers.get('content-range') + ' ' + await r.text(); });
            """,
        )
        waitFor("seeked", 20_000) { js("return window.heard && window.part") != null }
        assertEquals("1.5/2", js("return window.heard"))
        assertEquals("206 bytes 0-3/16044 RIFF", js("return window.part"))
    }

    @Test
    fun hugeStateIsDroppedInsteadOfCrashing() {
        open("/items/5")
        waitVisible("/items/5")
        js("const m = document.querySelector('[name=memo]'); m.value = 'x'.repeat(1_500_000); m.dispatchEvent(new Event('input', { bubbles: true }))")
        SystemClock.sleep(1_500)
        scenario.recreate()
        waitVisible("/items/5")
        assertEquals("", js("return document.querySelector('[name=memo]').value"))
    }

    private fun waitFreed(what: String, reference: WeakReference<*>) {
        try {
            waitFor("$what is freed", 20_000) {
                Runtime.getRuntime().gc()
                System.runFinalization()
                SystemClock.sleep(200)
                reference.get() == null
            }
        } catch (error: AssertionError) {
            val leaks = leaks()
            // The first releases of Android 14 keep every activity themselves (UiModeManager).
            if (leaks is HeapAnalysisSuccess && leaks.applicationLeaks.isEmpty() && leaks.libraryLeaks.isNotEmpty()) return
            throw AssertionError("${error.message}\n$leaks")
        }
    }

    /** What keeps activities and views that are gone. */
    private fun leaks(): HeapAnalysis {
        val dump = File(InstrumentationRegistry.getInstrumentation().targetContext.cacheDir, "leaks.hprof")
        Debug.dumpHprofData(dump.path)
        return HeapAnalyzer(OnAnalysisProgressListener.NO_OP).analyze(
            heapDumpFile = dump,
            leakingObjectFinder = FilteringLeakingObjectFinder(AndroidObjectInspectors.appLeakingObjectFilters),
            referenceMatchers = AndroidReferenceMatchers.appDefaults,
            objectInspectors = AndroidObjectInspectors.appDefaults,
        ).also { dump.delete() }
    }

    @Test
    fun closedScreensAndActivitiesAreFreed() {
        open("/items/5")
        waitVisible("/items/5")
        val page = onMain { WeakReference(webView(it)) }
        Espresso.pressBack()
        waitVisible("/")
        waitFreed("the page", page)
        val activity = onMain { WeakReference(it) }
        scenario.recreate()
        waitVisible("/")
        waitFreed("the activity", activity)
    }

    @Test
    fun rotationKeepsTheScreensAndFitsThem() {
        tap("アイテム 5")
        waitVisible("/items/5")
        js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true })); scrollTo(0, 300)")
        SystemClock.sleep(500)
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        try {
            automation.setRotation(UiAutomation.ROTATION_FREEZE_90)
            waitFor("landscape") { onMain { it.shell.view.width > it.shell.view.height } }
            waitVisible("/items/5")
            assertEquals("kept", js("return document.querySelector('[name=memo]').value"))
            assertEquals(300.0, (js("return scrollY") as Number).toDouble(), 2.0)
            assertDrawn("メモ")
            screenshot("landscape")
        } finally {
            automation.setRotation(UiAutomation.ROTATION_FREEZE_0)
        }
        waitFor("portrait") { onMain { it.shell.view.width < it.shell.view.height } }
        waitVisible("/items/5")
        Espresso.pressBack()
        waitVisible("/")
        assertDrawn("アイテム 3")
        automation.setRotation(UiAutomation.ROTATION_UNFREEZE)
    }

    /** Gives the display another size, as a foldable does when it opens. */
    private fun resizeDisplay(size: String, isDone: (width: Int, height: Int) -> Boolean) {
        InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand("wm size $size").close()
        waitFor("display $size") { onMain { isDone(it.shell.view.width, it.shell.view.height) } }
        SystemClock.sleep(1_000)
    }

    private fun topParagraph() = js(
        "return [...document.querySelectorAll('p')].findIndex((p) => p.getBoundingClientRect().bottom > 1)",
    ) as Int

    @Test
    fun unfoldingKeepsThePageAsItIs() {
        val before = onMain { it }
        open("/items/5")
        waitVisible("/items/5")
        open("/article")
        waitVisible("/article")
        js("window.isSamePage = true; scrollTo(0, 6000)")
        SystemClock.sleep(500)
        val paragraph = topParagraph()
        try {
            resizeDisplay("2208x1840") { width, height -> width > height }
            waitVisible("/article")
            assertTrue("the activity stays", onMain { it } === before)
            assertEquals(true, js("return window.isSamePage"))
            assertEquals(paragraph.toDouble(), topParagraph().toDouble(), 1.0)
            assertDrawn("幅が変わる")
            screenshot("unfolded")
            Espresso.pressBack()
            waitVisible("/items/5")
            // Nothing told the shell about this text, so only the page itself has it.
            js("document.querySelector('[name=memo]').value = 'typed'")
        } finally {
            resizeDisplay("reset") { width, height -> width < height }
        }
        waitVisible("/items/5")
        assertEquals("typed", js("return document.querySelector('[name=memo]').value"))
        assertDrawn("メモ")
    }

    @Test
    fun tabsMoveBesideThePageOnAWideDisplay() {
        fun bars() = onMain { activity -> findAll(activity.shell.view) { it is NavigationBarView && it.isShown }.map { it.javaClass } }
        fun badge() = onMain { activity -> (findAll(activity.shell.view) { it is NavigationBarView }.single() as NavigationBarView).getBadge(2)?.number }
        assertEquals(listOf(BottomNavigationView::class.java), bars())
        onMain { it.shell.setTabBadge("settings", "3") }
        try {
            resizeDisplay("2208x1840") { width, height -> width > height }
            assertEquals(listOf(NavigationRailView::class.java), bars())
            assertEquals(3, badge())
            screenshot("rail")
            onMain { activity ->
                val rail = findAll(activity.shell.view) { it is NavigationRailView }.single() as NavigationRailView
                assertEquals(1, rail.selectedItemId)
                assertEquals(rail.right, IntArray(2).also(webView(activity)::getLocationInWindow)[0])
                rail.selectedItemId = 2
            }
            waitVisible("/settings")
        } finally {
            resizeDisplay("reset") { width, height -> width < height }
        }
        assertEquals(listOf(BottomNavigationView::class.java), bars())
        assertEquals(3, badge())
        assertEquals(2, onMain { activity -> (findAll(activity.shell.view) { it is BottomNavigationView }.single() as BottomNavigationView).selectedItemId })
        waitVisible("/settings")
        assertDrawn("このアプリについて")
    }

    @Test
    fun listAndDetailShareAWideDisplay() {
        fun shown() = onMain { activity -> findAll(activity.shell.view.children.drop(1).first()) { it is WebView && it.isShown }.map { web -> IntArray(2).also(web::getLocationInWindow)[0] to web.width } }
        fun urls() = status().screens.filter { it.url != "/settings" }.map { it.url }
        onMain { activity -> activity.shell.debug!!.splitTabs(setOf("home")) }
        tap("アイテム 5")
        waitVisible("/items/5")
        js("window.isSamePage = true; document.querySelector('[name=memo]').value = 'typed'")
        val page = onMain { webView(it) }
        try {
            resizeDisplay("2208x1840") { width, height -> width > height }
            waitVisible("/items/5")
            screenshot("split")
            val (list, detail) = shown().sortedBy { it.first }.also { assertEquals("$it", 2, it.size) }
            assertTrue("$list $detail", list.first + list.second <= detail.first && list.second < detail.second)
            assertEquals(true, js("return window.isSamePage"))
            assertTrue("the detail keeps its WebView", onMain { webView(it) } === page)

            // Another row takes the place of the detail.
            onMain { activity ->
                val webViews = findAll(activity.shell.view.children.drop(1).first()) { it is WebView && it.isShown }
                (webViews.minBy { IntArray(2).also(it::getLocationInWindow)[0] } as WebView)
                    .evaluateJavascript("[...document.querySelectorAll('button')].find((b) => b.textContent.includes('アイテム 6')).click()", null)
            }
            waitVisible("/items/6")
            assertEquals(listOf("/", "/items/6"), urls())
            // From the detail screens go on top of each other, beside the list.
            tap("次へ")
            waitVisible("/items/61")
            assertEquals(listOf("/", "/items/6", "/items/61"), urls())
            assertEquals(2, status().screens.count { it.isVisible })
            Espresso.pressBack()
            waitVisible("/items/6")
            js("window.isSamePage = true; document.querySelector('[name=memo]').value = 'typed'")
        } finally {
            resizeDisplay("reset") { width, height -> width < height }
        }
        waitVisible("/items/6")
        assertEquals("typed", js("return document.querySelector('[name=memo]').value"))
        assertEquals(listOf("/items/6"), status().screens.filter { it.isVisible }.map { it.url })
        // The list is still drawn, under the detail, for the back gesture.
        val whole = 0 to onMain { it.shell.view.width }
        assertTrue("${shown()}", shown().all { it == whole })
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun sheetFitsTheUnfoldedDisplay() {
        tap("選ぶ")
        waitVisible("/pick")
        SystemClock.sleep(600)
        fun assertMedium() = onMain { activity ->
            val root = activity.shell.view
            val view = findAll(root) { (it.layoutParams as? CoordinatorLayout.LayoutParams)?.behavior is BottomSheetBehavior<*> }.last()
            val density = activity.resources.displayMetrics.density
            val state = "sheet ${view.left}..${view.right} from ${view.top} in ${root.width}x${root.height}"
            assertEquals(state, root.height / 2f, view.top.toFloat(), 2f)
            assertEquals(state, minOf(root.width.toFloat(), 640 * density), view.width.toFloat(), 2f)
            assertEquals(state, root.width / 2f, (view.left + view.right) / 2f, 2f)
        }
        assertMedium()
        try {
            resizeDisplay("2208x1840") { width, height -> width > height }
            assertMedium()
            screenshot("unfolded-sheet")
        } finally {
            resizeDisplay("reset") { width, height -> width < height }
        }
        assertMedium()
        tap("b")
        waitVisible("/")
        waitFor("result") { text("#picked") == "b" }
    }

    /** Where the screen on top is while it comes in, frame by frame. */
    private fun entryOffsets(path: String): List<Float> {
        val offsets = mutableListOf<Float>()
        val listener = onMain { activity ->
            val stack = generateSequence(webView(activity) as View) { it.parent as? View }.first { it.javaClass.simpleName == "ScreenStack" } as ViewGroup
            ViewTreeObserver.OnPreDrawListener {
                offsets += stack.children.last().translationX
                true
            }.also(activity.shell.view.viewTreeObserver::addOnPreDrawListener)
        }
        open(path)
        waitVisible(path)
        onMain { it.shell.view.viewTreeObserver.removeOnPreDrawListener(listener) }
        return offsets
    }

    @Test
    fun theLanguageChangesEveryScreen() {
        assertEquals("ja", onMain { it.shell.language?.locale })
        onMain { it.shell.store["cart"] = 3 }
        val fromTheRight = entryOffsets("/items/5")
        assertTrue("$fromTheRight", fromTheRight.any { it > 0 } && fromTheRight.none { it < 0 })
        js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        open("/language")
        waitVisible("/language")
        SystemClock.sleep(500)

        tap("العربية")
        waitFor("Arabic page") { runCatching { text("#locale") }.getOrNull() == "ar rtl ar" }
        waitVisible("/language")
        assertEquals("rtl ar", js("return document.documentElement.dir + ' ' + document.documentElement.lang"))
        onMain { activity ->
            assertEquals("اللغة", toolbar(activity).title.toString())
            val tabs = findAll(activity.shell.view) { it is BottomNavigationView }.single() as BottomNavigationView
            assertEquals(listOf("الرئيسية", "الإعدادات"), List(tabs.menu.size()) { tabs.menu.getItem(it).title.toString() })
            assertEquals("إعادة المحاولة", activity.shell.context.getString(dev.mnwui.R.string.mnwui_retry))
            val back = toolbar(activity).children.single { it.contentDescription == "رجوع" }
            assertTrue("back at ${back.left}", back.left > toolbar(activity).width / 2)
            assertEquals(3, activity.shell.store["cart"])
        }
        screenshot("arabic")

        val fromTheLeft = entryOffsets("/items/1")
        assertTrue("$fromTheLeft", fromTheLeft.any { it < 0 } && fromTheLeft.none { it > 0 })
        screenshot("arabic-item")
        Espresso.pressBack()
        waitVisible("/language")
        Espresso.pressBack()
        waitVisible("/items/5")
        assertEquals("kept rtl", js("return document.querySelector('[name=memo]').value + ' ' + document.documentElement.dir"))

        onMain { it.shell.setLocale(null) }
        waitFor("Japanese page") { runCatching { js("return document.documentElement.dir") }.getOrNull() == "ltr" }
        assertEquals(null, onMain { it.shell.language?.chosen })
    }

    @Test
    fun recreatedActivityShowsTheOpenModal() {
        open("/items/5")
        waitVisible("/items/5")
        open("/pick")
        waitVisible("/pick")
        scenario.recreate()
        waitVisible("/pick")
        assertEquals(4, status().screens.size)
        screenshot("recreated-sheet")
        tap("a")
        waitVisible("/items/5")
        waitFor("focus again") { text("#log")?.endsWith("blur focus") == true }
    }

    @Test
    fun leavingWhileTheNextScreenLoadsStaysOnTheScreenBelow() {
        open("/settings")
        waitVisible("/settings")
        open("/about")
        waitFor("native screen") { status().screens.last { it.isVisible }.phase == ScreenPhase.Native }
        SystemClock.sleep(600)
        onMain { activity ->
            val about = activity.about!!
            // The next screen is pushed after 150 ms, while the opener is still sliding away.
            MainScope().launch { activity.shell.open("/slow?delay=1000", about.screen) }
            activity.shell.close(about.screen)
        }
        SystemClock.sleep(1_500)
        waitVisible("/settings")
        assertEquals(2, status().screens.size)
    }

    @Test
    fun leavingWhileTheReplacementLoadsStaysOnTheScreenBelow() {
        tap("アイテム 1")
        waitVisible("/items/1")
        tap("差し替え")
        Espresso.pressBack()
        SystemClock.sleep(1_500)
        waitVisible("/")
        assertEquals(listOf("/", "/settings"), status().screens.map { it.url })
    }

    @Test
    fun barsHaveTheColoursOfTheWebTheme() {
        scenario.close()
        scenario = ActivityScenario.launch(
            Intent(InstrumentationRegistry.getInstrumentation().targetContext, MainActivity::class.java).putExtra("theme", true),
        )
        waitVisible("/")
        val theme = MainActivity.THEME
        val tabBar = onMain { activity -> findAll(activity.shell.view) { it is BottomNavigationView }.first() }
        assertEquals("tab bar", theme.surfaceContainer, colorAt(tabBar, 4, 4))
        // The indicator is wider than the icon in it.
        val icon = onMain { findAll(tabBar) { it is ImageView && it.isShown }.first() }
        assertEquals("selected tab", theme.secondaryContainer, colorAt(icon, -icon.width / 4, icon.height / 2))

        open("/bottom")
        waitVisible("/bottom")
        val bar = onMain(::toolbar)
        assertEquals("app bar", theme.surface, colorAt(bar, bar.width / 2, bar.height - 4))
        Espresso.pressBack()
        waitVisible("/")
        js("document.body.style.minHeight = '300vh'; window.scrollTo(0, 1000)")
        val scrolled = onMain(::toolbar)
        waitFor("the colour of a scrolled bar") { colorAt(scrolled, scrolled.width / 2, scrolled.height - 4) == theme.surfaceContainer }
    }

    /** What is on the screen at a place in the view, as `#rrggbb`. */
    private fun colorAt(view: View, x: Int, y: Int): String {
        val location = IntArray(2).also { onMain { _ -> view.getLocationOnScreen(it) } }
        val screen = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
        return "#%06x".format(screen.getPixel(location[0] + x, location[1] + y) and 0xffffff)
    }

    @Test
    fun screenOnTopOfAnotherKeepsItsBarBelowTheStatusBar() {
        open("/items/5")
        waitVisible("/items/5")
        val (bar, limit) = onMain { activity ->
            val insets = ViewCompat.getRootWindowInsets(activity.shell.view)!!.getInsets(WindowInsetsCompat.Type.statusBars())
            IntArray(2).also(toolbar(activity)::getLocationInWindow)[1] to insets.top
        }
        assertTrue("the bar starts at $bar, the status bar ends at $limit", limit > 0 && bar >= limit)
    }

    @Test
    fun barAtTheBottomStaysAboveTheSystemBar() {
        open("/bottom")
        waitVisible("/bottom")
        SystemClock.sleep(500)
        val bottom = (js("return document.querySelector('#bar').getBoundingClientRect().bottom * devicePixelRatio") as Number).toDouble()
        // A page is a whole number of CSS pixels high.
        val density = onMain { it.resources.displayMetrics.density }
        val (page, limit) = onMain { activity ->
            val top = IntArray(2).also(webView(activity)::getLocationInWindow)[1]
            val bars = ViewCompat.getRootWindowInsets(activity.shell.view)!!.getInsets(WindowInsetsCompat.Type.systemBars())
            top to activity.shell.view.rootView.height - bars.bottom
        }
        assertTrue("the bar ends at ${page + bottom}, the system bar starts at $limit", page + bottom < limit + density)
        assertEquals("the page was drawn at another height first", js("return String(innerHeight)"), text("#first"))

        // TalkBack must be told of the height the page has now, not of an earlier one.
        assertReadable("送信", "")
        val window = InstrumentationRegistry.getInstrumentation().uiAutomation.rootInActiveWindow
        val told = Rect().also(find(window, "送信")!!::getBoundsInScreen).bottom
        val drawn = onMain { IntArray(2).also(webView(it)::getLocationOnScreen)[1] } + bottom
        assertEquals("the end of the bar for TalkBack", drawn, told.toDouble(), 2.0 * density)
    }

    @Test
    fun screenOpenedWhileTheReplacementLoadsComesOnTop() {
        open("/redirect?then=/items/2")
        waitVisible("/items/2")
        assertEquals(listOf("/", "/items/7", "/items/2"), status().screens.map { it.url }.filter { it != "/settings" })
    }

    @Test
    fun screenCanRedirectAsSoonAsItIsDrawn() {
        open("/redirect")
        waitVisible("/items/7")
        assertEquals(3, status().screens.size)
        Espresso.pressBack()
        waitVisible("/")
    }

    @Test
    fun deepLinkSurvivesTheModalItArrivedOn() {
        open("/pick")
        waitVisible("/pick")
        onMain { activity ->
            activity.shell.open(Uri.parse("app:///slow?delay=1000"))
            activity.onBackPressedDispatcher.onBackPressed()
        }
        waitVisible("/slow?delay=1000")
    }

    @Test
    fun recreatedActivityShowsTheSameScreens() {
        tap("アイテム 5")
        waitVisible("/items/5")
        js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true })); scrollTo(0, 300)")
        SystemClock.sleep(500)
        scenario.recreate()
        waitVisible("/items/5")
        assertEquals("kept", js("return document.querySelector('[name=memo]').value"))
        assertEquals(300.0, (js("return scrollY") as Number).toDouble(), 2.0)
        Espresso.pressBack()
        waitVisible("/")
    }

    /** Runs [block] once the shell of the activity that [create] brings up is in its window, and has not drawn yet. */
    private fun beforeFirstFrame(create: () -> Unit, block: (MainActivity) -> Unit) {
        val monitor = ActivityLifecycleMonitorRegistry.getInstance()
        val callback = ActivityLifecycleCallback { activity, stage ->
            if (stage == Stage.CREATED) (activity as MainActivity).shell.view.doOnAttach { block(activity) }
        }
        onMain { monitor.addLifecycleCallback(callback) }
        create()
        onMain { monitor.removeLifecycleCallback(callback) }
    }

    private fun recreate() {
        scenario.recreate()
    }

    private fun relaunch() {
        scenario.close()
        scenario = ActivityScenario.launch(MainActivity::class.java)
    }

    @Test
    fun theFirstFrameIsNotAnEmptyShell() {
        // An activity that is created again keeps its window, and a new one gets a new window.
        for ((name, create) in listOf("recreate" to ::recreate, "launch" to ::relaunch)) {
            var first: String? = null
            beforeFirstFrame(create) { activity ->
                val view = activity.shell.view
                view.viewTreeObserver.addOnDrawListener {
                    val hasSpinner = findAll(view) { it is CircularProgressIndicator && it.isShown }.isNotEmpty()
                    if (first == null) first = if (hasSpinner) "spinner" else activity.shell.status.screens.first().phase.name
                }
            }
            waitVisible("/")
            // A slow device may need the spinner.
            assertTrue("$name: $first", first in listOf(ScreenPhase.Ready.name, "spinner"))
        }
    }

    @Test
    fun anAppThatTakesTheShellAwayWhileItStartsStillDraws() {
        var frames = 0
        beforeFirstFrame(::relaunch) { activity ->
            activity.window.decorView.viewTreeObserver.addOnDrawListener { frames++ }
            activity.shell.view.post { activity.setContentView(TextView(activity)) }
        }
        waitFor("a frame") { frames > 0 }
    }

    /** Android takes the state while the activity stops, and the last input can arrive after that. */
    @Test
    fun inputReportedAfterTheStateWasSavedIsKept() {
        tap("アイテム 5")
        waitVisible("/items/5")
        val page = onMain(::webView)
        scenario.moveToState(Lifecycle.State.CREATED)
        onMain { page.evaluateJavascript("const m = document.querySelector('[name=memo]'); m.value = 'late'; m.dispatchEvent(new Event('input', { bubbles: true }))", null) }
        waitFor("the report") { onMain { File(it.noBackupFilesDir, "mnwui-state").exists() } }
        // Comes back with the state it was stopped with.
        onMain { it.recreate() }
        scenario.moveToState(Lifecycle.State.RESUMED)
        waitVisible("/items/5")
        assertEquals("late", js("return document.querySelector('[name=memo]').value"))
        assertFalse(onMain { File(it.noBackupFilesDir, "mnwui-state").exists() })
    }

    @Test
    fun notificationInFrontReachesTheScreenAndItsTapOpensTheUrl() {
        allowNotifications()
        open("/notifications")
        waitVisible("/notifications")
        val notification = sendPush("front", "/notifications?from=front")
        waitText("received", "\"title\":\"front\"", "\"url\":\"/notifications?from=front\"")
        assertEquals("mnwui", notification.notification.channelId)
        notification.notification.contentIntent.send()
        waitVisible("/notifications?from=front")
        waitText("opened")
        assertEquals(3, status().screens.count { it.url == "/" || it.url.startsWith("/notifications") })
        tap("消去")
        waitFor("cleared") { manager.activeNotifications.isEmpty() }
    }

    @Test
    fun notificationInTheBackgroundOpensOverTheScreensThatWereThere() {
        allowNotifications()
        tap("アイテム 3")
        waitVisible("/items/3")
        shell("input keyevent KEYCODE_HOME")
        waitFor("background") { onMain { it.lifecycle.currentState } == Lifecycle.State.CREATED }
        // Firebase shows this one itself, and its tap carries the data only.
        sendPush("back", "https://example.com/notifications?from=back")
        tapNotification("back")
        waitVisible("/notifications?from=back")
        waitText("opened", "from=back")
        assertTrue(status().screens.any { it.url == "/items/3" })
    }

    @Test
    fun notificationStartsTheApp() {
        allowNotifications()
        scenario.close()
        sendPush("cold", "/notifications?from=cold")
        tapNotification("cold")
        val deadline = SystemClock.uptimeMillis() + 30_000
        while (startedByTap == null && SystemClock.uptimeMillis() < deadline) {
            InstrumentationRegistry.getInstrumentation().runOnMainSync {
                startedByTap = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).firstOrNull() as? MainActivity
            }
            SystemClock.sleep(30)
        }
        waitVisible("/notifications?from=cold")
        waitText("opened", "from=cold")
    }

    @Test
    fun registeringWithoutAFirebaseProjectFails() {
        open("/notifications")
        waitVisible("/notifications")
        tap("登録")
        waitText("failed unavailable")
    }
}
