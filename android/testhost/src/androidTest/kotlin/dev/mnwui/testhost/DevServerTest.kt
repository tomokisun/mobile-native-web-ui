package dev.mnwui.testhost

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.TextView
import androidx.core.view.children
import androidx.core.view.descendants
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import dev.mnwui.contract.Presentation
import dev.mnwui.shell.ScreenPhase
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Changes the source behind tools/dev-server.mjs, which run-tests.sh starts, while its screens are open. */
@RunWith(AndroidJUnit4::class)
class DevServerTest {
    private companion object {
        const val SERVER = "http://10.0.2.2:5199"
        const val ITEM = "src/screens/item.tsx"
    }

    private lateinit var scenario: ActivityScenario<MainActivity>

    @Before
    fun needsAPage() = assumeTrue("the WebView is new enough", canRunPages())

    @After
    fun stop() {
        if (!::scenario.isInitialized) return
        scenario.close()
        post("/__test/reset")
    }

    private fun launch(server: String = SERVER) {
        val intent = Intent(ApplicationProvider.getApplicationContext(), MainActivity::class.java).putExtra("devServer", server)
        scenario = ActivityScenario.launch(intent)
    }

    // region Helpers

    private fun <T> onMain(block: (MainActivity) -> T): T {
        var result: Result<T>? = null
        scenario.onActivity { result = runCatching { block(it) } }
        return result!!.getOrThrow()
    }

    /** The first page of a fresh dev server waits until its packages are bundled. */
    private fun waitFor(what: String, timeoutMs: Long = 60_000, condition: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            if (condition()) return
            SystemClock.sleep(50)
        }
        throw AssertionError("timed out: $what\n" + onMain { activity ->
            "${activity.shell.status}\n" + activity.metrics.takeLast(12).joinToString("\n") { "${it.name} ${it.fields}" }
        })
    }

    private fun waitVisible(url: String) = waitFor("visible $url") {
        onMain { it.shell.status.screens.last { screen -> screen.isVisible } }.let { it.url == url && it.phase == ScreenPhase.Ready } &&
            js("return document.readyState") == "complete"
    }

    /** The first child of the shell holds the spares. */
    private fun shown(activity: MainActivity): Sequence<View> =
        activity.shell.view.children.drop(1).flatMap { (it as ViewGroup).descendants }.filter { it.isShown }

    private fun js(script: String): Any? {
        val latch = CountDownLatch(1)
        var result = "null"
        onMain { activity ->
            val webView = shown(activity).filterIsInstance<WebView>().lastOrNull() ?: return@onMain latch.countDown()
            webView.evaluateJavascript("(() => { $script })()") {
                result = it
                latch.countDown()
            }
        }
        // A page that reloads may never answer.
        latch.await(5, TimeUnit.SECONDS)
        return JSONArray("[$result]").opt(0).takeUnless { it == JSONObject.NULL }
    }

    private fun open(path: String) = onMain { it.shell.open(Uri.parse("app://$path")) }

    private fun edit(file: String, from: String, to: String) =
        post("/__test/edit", JSONObject().put("file", file).put("from", from).put("to", to))

    private fun post(path: String, body: JSONObject = JSONObject()) {
        val connection = URL(SERVER + path).openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.doOutput = true
        connection.outputStream.use { it.write(body.toString().toByteArray()) }
        assertEquals(200, connection.responseCode)
        connection.disconnect()
    }

    private fun errorWindow() =
        js("return document.querySelector('mnwui-error-overlay')?.shadowRoot.querySelector('.window').textContent ?? null") as String?

    private fun screenshot(name: String) {
        SystemClock.sleep(300)
        val bitmap = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot() ?: return
        val directory = InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir("screenshots")
        File(directory, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // endregion

    @Test
    fun changesTheScreenInPlace() {
        launch()
        waitVisible("/")
        open("/items/3")
        waitVisible("/items/3")
        js("window.isSamePage = true; const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        edit(ITEM, ">カート<", ">かご<")
        waitFor("change") { js("return document.body.textContent.includes('かご')") == true }

        edit(ITEM, "const nav = useNavigation();", "const nav = useNavigation(); JSON.parse('{');")
        waitFor("error window") { errorWindow()?.contains("item.tsx:11") == true }
        screenshot("dev-error")
        edit(ITEM, " JSON.parse('{');", "")
        waitFor("fixed") { errorWindow() == null }
        assertEquals("true kept", js("return window.isSamePage + ' ' + document.querySelector('[name=memo]').value"))
    }

    @Test
    fun changesRoutesAndHearsAboutTheStacks() {
        launch()
        waitVisible("/")
        edit("src/screens/short.tsx", "options:", "presentation: 'modal', options:")
        waitFor("new routes") {
            open("/short")
            waitVisible("/short")
            val isModal = onMain { it.shell.status.screens.last().presentation } == Presentation.Modal
            if (!isModal) {
                onMain { it.onBackPressedDispatcher.onBackPressed() }
                waitVisible("/")
            }
            isModal
        }
        waitFor("report") {
            val connection = URL("$SERVER/__mnwui/dev/events").openConnection() as HttpURLConnection
            connection.readTimeout = 2_000
            runCatching {
                connection.inputStream.bufferedReader().lineSequence().first { "\"type\":\"status\"" in it && "Android" in it }
            }.also { connection.disconnect() }.getOrNull()?.contains("\"url\":\"/short\"") == true
        }
    }

    @Test
    fun mayReloadThePageAgainAndAgain() {
        launch()
        waitVisible("/")
        open("/items/3")
        waitVisible("/items/3")
        for (reload in 1..5) {
            js("setTimeout(() => location.reload())")
            waitFor("reload $reload") { onMain { activity -> activity.metrics.count { it.name == "screen.recover" && it.fields["url"] == "/items/3" } } >= reload }
            waitVisible("/items/3")
        }
        // A picked image comes from the app, on the origin of the page.
        val files = File(ApplicationProvider.getApplicationContext<Context>().cacheDir, "mnwui-files")
        File(files, "picked.png").outputStream().use { Bitmap.createBitmap(3, 2, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, it) }
        js("const i = new Image(); i.onload = () => { window.picked = i.naturalWidth; }; i.src = '/__mnwui/files/picked.png'")
        waitFor("picked image") { (js("return window.picked ?? 0") as Number).toInt() == 3 }
    }

    @Test
    fun missingServerSaysWhere() {
        launch("http://10.0.2.2:5198")
        waitFor("failed") { onMain { it.shell.status.screens.first().phase } == ScreenPhase.Failed }
        screenshot("dev-server-missing")
        val texts = onMain { activity -> shown(activity).filterIsInstance<TextView>().map { it.text.toString() }.toList() }
        assertTrue("$texts", texts.any { "10.0.2.2:5198" in it })
    }
}
