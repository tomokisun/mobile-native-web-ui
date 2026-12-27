package dev.mnwui.testhost

import android.view.View
import android.view.ViewGroup
import android.webkit.WebSettings
import android.widget.Button
import android.widget.TextView
import androidx.core.view.children
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import dev.mnwui.shell.ScreenPhase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeFalse
import org.junit.Test
import org.junit.runner.RunWith

/** [ShellTest] needs a WebView that can run a page. The ones Android 10 to 12 were released with cannot. */
fun canRunPages(): Boolean {
    val userAgent = WebSettings.getDefaultUserAgent(InstrumentationRegistry.getInstrumentation().targetContext)
    return Regex("Chrome/(\\d+)").find(userAgent)!!.groupValues[1].toInt() >= 109
}

@RunWith(AndroidJUnit4::class)
class OldWebViewTest {
    @Test
    fun asksForAnUpdateInsteadOfCrashing() {
        assumeFalse("the WebView is too old", canRunPages())
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            Thread.sleep(3_000)
            scenario.onActivity { activity ->
                val failure = activity.metrics.first { it.name == "screen.failed" }.fields["message"].toString()
                assertTrue(failure, failure.startsWith("webview_too_old: "))
                assertEquals(ScreenPhase.Failed, activity.shell.status.screens.first().phase)
                val texts = texts(activity.shell.view)
                assertTrue("$texts", activity.shell.context.getString(dev.mnwui.R.string.mnwui_webview_title) in texts)
                // There may be no store on the device, which must not end the app either.
                buttons(activity.shell.view).last { it.text == activity.shell.context.getString(dev.mnwui.R.string.mnwui_webview_update) }.performClick()
            }
        }
    }

    private fun all(view: View): List<View> = listOf(view) + ((view as? ViewGroup)?.children?.flatMap { all(it) }?.toList() ?: emptyList())

    private fun texts(view: View) = all(view).filterIsInstance<TextView>().filter { it.isShown }.map { it.text.toString() }

    private fun buttons(view: View) = all(view).filterIsInstance<Button>().filter { it.isShown }
}
