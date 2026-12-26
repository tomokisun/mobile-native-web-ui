package dev.mnwui.bench

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.view.Choreographer
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellMetric
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.concurrent.thread

/**
 * One pass for bench/run.py, the Android twin of bench/app/ios. Uses only the SDK's public API,
 * so the same harness measures any version of it. The `mnwuiBench` extra takes `all` or a
 * comma-separated list of sections, `mnwuiBenchScale` multiplies their samples.
 * Writes bench.json: every metric maps to its raw samples.
 */
class Bench(private val activity: MainActivity, private val shell: Shell, private val events: List<ShellMetric>, private val createdAt: Double) {
    private val sections = (activity.intent.getStringExtra("mnwuiBench") ?: "all").split(",").toSet()
    private val scale = (activity.intent.getStringExtra("mnwuiBenchScale")?.toIntOrNull() ?: 1).coerceAtLeast(1)
    private val samples = mutableMapOf<String, MutableList<Double>>()
    private val files = activity.getExternalFilesDir(null)!!

    suspend fun run() {
        val ready = event("launch.firstReady", 0)
        val started = now() - (SystemClock.uptimeMillis() - Process.getStartUptimeMillis())
        add("launch.scene", createdAt - started)
        add("launch.warm", events.first { it.name == "webview.warm" }.at - started)
        add("launch.firstReady", ready.at - started)
        add("launch.sdk", ready.at - createdAt)
        launchSteps(ready.at)
        waitForSpare()
        delay(500)
        checkpoint("idle")
        // Runs alone, with the demo's web bundle in place of the bench's own screens.
        if ("demo" in sections) demo()
        if ("probe" in sections) probe()
        if (runs("tab")) tab()
        if (runs("push")) repeat(10 * scale) { push(it) }
        if (runs("push")) repeat(10 * scale) { paint(it) }
        if (runs("touch")) touch()
        if (runs("list")) repeat(8 * scale) {
            list("list")
            list("long")
            list("rows")
        }
        if (runs("scroll")) repeat(2 * scale) { scroll() }
        if (runs("fling")) repeat(3 * scale) { fling() }
        if (runs("burst")) repeat(scale) { for (interval in listOf(100L, 300L, 500L)) burst(6, interval) }
        if (runs("restore")) repeat(scale) { restore() }
        if (runs("store")) repeat(scale) { store() }
        if (runs("bridge")) repeat(5 * scale) { bridge() }
        if (runs("soak")) {
            repeat(scale) { burst(50, 60, keeps = false) }
            waitForSpare()
            delay(1000)
            checkpoint("soaked")
        }
        File(files, "bench.tmp").apply { writeText(JSONObject(samples.mapValues { JSONArray(it.value) }).toString()) }.renameTo(File(files, "bench.json"))
    }

    /** Where `launch.sdk` goes. Each step starts where the one before it ends. */
    private fun launchSteps(readyAt: Double) {
        // The demo's pages do not report these.
        val page = (events.firstOrNull { it.name == "bench.page" } ?: return).fields["data"] as JSONObject
        val render = events.first { it.name == "screen.render" }.fields
        val ends = listOf(
            "open" to page.getDouble("opened"),
            "html" to page.optDouble("html").takeIf { it > 0 },
            "parse" to page.optDouble("parse").takeIf { it > 0 },
            "script" to page.optDouble("script").takeIf { it > 0 },
            "evaluate" to page.getDouble("evaluated"),
            "warm" to events.first { it.name == "webview.warm" }.at,
            "request" to render["receivedAt"] as? Double,
            "commit" to render["committedAt"] as? Double,
            "paint" to render["readyAt"] as? Double,
            "settle" to readyAt,
        )
        var from = createdAt
        for ((step, end) in ends) {
            if (end == null) continue
            add("launch.step.$step", end - from)
            from = end
        }
    }

    // region Sections

    /** Tap → push with a warm spare, frame pacing of the animation, and the time until the next spare is warm. */
    private suspend fun push(i: Int) {
        waitForSpare()
        delay(200)
        val tapped = now()
        val before = events.size
        val frames = FrameMonitor()
        shell.open("/items/$i", null)
        record("push", tapped, before)
        renderSteps("push", before, mapOf("/items/$i" to tapped))
        delay(300)
        add("push.lateFrameMs", frames.stop())
        val warm = event("webview.warm", before)
        add("pool.refill", warm.at - tapped)
        add("warm.total", warm.fields["ms"] as Double)
        back()
    }

    /** Tap → the first frame that shows the next page. Apart from [push], because reading the screen takes time itself. */
    private suspend fun paint(i: Int) = coroutineScope {
        waitForSpare()
        delay(200)
        val tapped = now()
        val painted = async { blockShownAt(tapped) }
        shell.open("/items/$i", null)
        add("push.tapToPainted", painted.await() - tapped)
        delay(300)
        back()
    }

    private suspend fun blockShownAt(tapped: Double): Double {
        while (!showsBlock() && now() - tapped < 2000) delay(1)
        return now()
    }

    /** True once the block of colour that some pages have is on screen. */
    private suspend fun showsBlock(): Boolean {
        val screen = Bitmap.createBitmap(90, 200, Bitmap.Config.ARGB_8888)
        val copied = CompletableDeferred<Int>()
        PixelCopy.request(activity.window, screen, { copied.complete(it) }, Handler(Looper.getMainLooper()))
        if (copied.await() != PixelCopy.SUCCESS) return false
        val pixels = IntArray(screen.width * screen.height)
        screen.getPixels(pixels, 0, screen.width, 0, 0, screen.width, screen.height)
        return pixels.any { Color.red(it) > 200 && Color.green(it) < 100 && Color.blue(it) > 200 }
    }

    /** The first visit to a tab, then going back and forth between two that are drawn. */
    private suspend fun tab() = coroutineScope {
        waitForSpare()
        for (i in 0..20) {
            delay(300)
            val tapped = now()
            val before = events.size
            val painted = if (i == 0) async { blockShownAt(tapped) } else null
            shell.open(if (i % 2 == 0) "/more" else "/", null)
            add(if (i == 0) "tab.first.tapToShown" else "tab.switch.tapToShown", now() - tapped)
            // The tab may show before its page is ready.
            if (painted != null) {
                add("tab.first.tapToPainted", painted.await() - tapped)
                event("screen.render", before)
                renderSteps("tab.first", before, mapOf("/more" to tapped))
            }
        }
        delay(500)
        checkpoint("tabs")
        shell.open("/", null)
    }

    /** What the main thread does until a tab shows for the first time. Goes to the job log, not into the table. */
    private suspend fun probe() {
        waitForSpare()
        delay(300)
        val before = events.size
        val tapped = now()
        val sampler = MainThreadSampler()
        shell.open("/more", null)
        val shown = now() - tapped
        val stacks = sampler.stop()
        delay(500)
        val lines = listOf("shown ${shown.toInt()}") + events.drop(before).map { "${(it.at - tapped).toInt()} ${it.name}" } + stacks
        File(files, "bench-profile.txt").writeText(lines.joinToString("\n"))
    }

    /** Taps on rows of a page. The first screens need 150 ms to fetch their data, the last ones have 200 rows to draw. */
    private suspend fun touch() {
        waitForSpare()
        shell.open("/links", null)
        delay(1000)
        for (i in (0..<8) + (10..<18)) {
            waitForSpare()
            delay(300)
            val before = events.size
            shell.store["touch"] = i
            event("push", before)
            record(if (i < 10) "touch" else "touchList", event("touch.up", before).at, before)
            delay(600)
            back()
        }
        back()
    }

    /** 200 rows, 1,000 rows, and 1,000 of which only those in view are drawn. */
    private suspend fun list(name: String) {
        waitForSpare()
        delay(200)
        val before = events.size
        shell.open("/$name", null)
        add("render.$name", event("screen.render", before).fields["ms"] as Double)
        delay(300)
        back()
    }

    /** Open, look for [interval] ms, go back, open the next: how often a spare was warm, and the wait it caused. */
    private suspend fun burst(n: Int, interval: Long, keeps: Boolean = true) {
        waitForSpare()
        val first = events.size
        val taps = HashMap<String, Double>()
        repeat(n) { i ->
            val tapped = now()
            val before = events.size
            taps["/items/$i"] = tapped
            shell.open("/items/$i", null)
            if (keeps) add("burst$interval.hitRate", if (record("burst$interval", tapped, before).fields["spareHit"] == true) 1.0 else 0.0)
            delay(interval)
            back()
        }
        if (keeps) renderSteps("burst$interval", first, taps)
    }

    /** Where the time from the tap to a drawn screen goes. Screens that closed before they were drawn are not in it. */
    private fun renderSteps(name: String, first: Int, taps: Map<String, Double>) {
        for (render in events.drop(first)) {
            if (render.name != "screen.render") continue
            val tapped = taps[render.fields["url"]] ?: continue
            val received = render.fields["receivedAt"] as? Double ?: continue
            val committed = render.fields["committedAt"] as Double
            val ready = render.fields["readyAt"] as Double
            add("$name.step.request", received - tapped)
            add("$name.step.commit", committed - received)
            add("$name.step.paint", ready - committed)
            add("$name.step.settle", render.at - ready)
        }
    }

    /** The demo's real screens: each one pushed twice, two tabs for the first time, then four deep and back. */
    private suspend fun demo() {
        val screens = listOf("detail" to "/items/3", "reviews" to "/items/3/reviews", "kit" to "/lab/kit", "form" to "/lab/form", "text" to "/lab/text")
        repeat(2 * scale) {
            for ((name, url) in screens) {
                waitForSpare()
                delay(300)
                val tapped = now()
                val before = events.size
                shell.open(url, null)
                record("demo.$name", tapped, before)
                delay(500)
                renderSteps("demo", before, mapOf(url to tapped))
                back()
            }
        }
        for (url in listOf("/lab", "/account")) {
            waitForSpare()
            delay(300)
            val tapped = now()
            shell.open(url, null)
            add("demo.tab.tapToShown", now() - tapped)
        }
        shell.open("/", null)
        for (id in 1..2) for (url in listOf("/items/$id", "/items/$id/reviews")) {
            waitForSpare()
            shell.open(url, null)
            delay(500)
        }
        waitForSpare()
        delay(500)
        checkpoint("demo")
        repeat(4) {
            val before = events.size
            back()
            delay(900)
            events.drop(before).filter { it.name == "screen.restore" }.forEach { add("demo.restore", it.fields["ms"] as Double) }
        }
    }

    private suspend fun scroll() {
        waitForSpare()
        val before = events.size
        shell.open("/scroll", null)
        val done = event("scroll.done", before).fields["data"] as JSONObject
        add("scroll.lateMs", done.getDouble("late"))
        add("scroll.worstMs", done.getDouble("worst"))
        back()
    }

    /** Four flicks in a row down 1,000 rows. How much of the list has no rows, on average over what is seen meanwhile. */
    private suspend fun fling() {
        waitForSpare()
        shell.open("/long", null)
        delay(1500)
        val page = shown(activity.window.decorView)!!
        val place = IntArray(2).also(page::getLocationInWindow)
        val area = Rect(place[0], place[1], place[0] + page.width, place[1] + page.height)
        val rowHeight = 56 * activity.resources.displayMetrics.density / 4
        val screen = Bitmap.createBitmap(area.width() / 4, area.height() / 4, Bitmap.Config.ARGB_8888)
        val pixels = IntArray(screen.width * screen.height)
        val blank = mutableListOf<Double>()
        val frames = FrameMonitor()
        repeat(4) {
            page.flingScroll(0, 12_000)
            val until = now() + 350
            while (now() < until) {
                val copied = CompletableDeferred<Int>()
                PixelCopy.request(activity.window, area, screen, { copied.complete(it) }, Handler(Looper.getMainLooper()))
                if (copied.await() != PixelCopy.SUCCESS) continue
                screen.getPixels(pixels, 0, screen.width, 0, 0, screen.width, screen.height)
                val bands = (screen.height / rowHeight).toInt()
                blank += (0 until bands).count { band -> isPlain(pixels, screen.width, (band * rowHeight).toInt(), ((band + 1) * rowHeight).toInt()) } / bands.toDouble()
                delay(16)
            }
        }
        add("fling.lateFrameMs", frames.stop())
        add("fling.blankRate", blank.average())
        add("fling.worstBlankRate", blank.max())
        delay(500)
        back()
    }

    /** Whether the left half of these lines, where the titles are, holds nothing but one or two shades of the background. */
    private fun isPlain(pixels: IntArray, width: Int, from: Int, to: Int): Boolean {
        var darkest = 255
        var lightest = 0
        for (y in from until to) for (x in 0 until width / 2) {
            val green = Color.green(pixels[y * width + x])
            darkest = minOf(darkest, green)
            lightest = maxOf(lightest, green)
        }
        return lightest - darkest < 60
    }

    private fun shown(view: View): WebView? = when (view) {
        is WebView -> view.takeIf { it.isShown }
        is ViewGroup -> (view.childCount - 1 downTo 0).firstNotNullOfOrNull { shown(view.getChildAt(it)) }
        else -> null
    }

    /** Four deep, then back: restores of screens that left the live window. */
    private suspend fun restore() {
        for (depth in 1..4) {
            waitForSpare()
            shell.open("/items/$depth", null)
            delay(500)
        }
        waitForSpare()
        delay(500)
        checkpoint("deep")
        repeat(4) {
            val before = events.size
            val tapped = now()
            val frames = FrameMonitor()
            back()
            delay(900)
            add("restore.lateFrameMs", frames.stop())
            events.drop(before).filter { it.name == "screen.restore" }.forEach {
                add("restore.total", it.fields["ms"] as Double)
                add("restore.backToReady", it.at - tapped)
            }
        }
    }

    /** The same push with little and with much shared state, which every new screen receives. */
    private suspend fun store() {
        for (name in listOf("store.small", "store.large")) {
            shell.store["rows"] = if (name == "store.large") rows() else null
            repeat(8) { i ->
                waitForSpare()
                delay(400)
                val tapped = now()
                val before = events.size
                shell.open("/items/$i", null)
                record(name, tapped, before)
                delay(400)
                back()
            }
        }
        shell.store["rows"] = null
    }

    private fun rows() = JSONArray(List(1000) { JSONObject(mapOf("id" to it, "title" to "アイテム $it", "price" to it * 100)) })

    private suspend fun bridge() {
        waitForSpare()
        shell.store["small"] = 1
        shell.store["large"] = rows()
        val before = events.size
        shell.open("/bridge", null)
        event("bridge.done", before)
        for (mark in events.drop(before)) {
            if (mark.name == "bridge.small" || mark.name == "bridge.large") add(mark.name, (mark.fields["data"] as JSONObject).getDouble("ms"))
        }
        shell.store["small"] = null
        shell.store["large"] = null
        back()
    }

    // endregion
    // region Helpers

    /** Goes back one screen and waits until it is gone. */
    private suspend fun back() {
        val depth = shell.status.screens.size
        activity.onBackPressedDispatcher.onBackPressed()
        while (shell.status.screens.size >= depth) delay(2)
    }

    private fun record(name: String, tapped: Double, before: Int): ShellMetric {
        val mark = events.drop(before).last { it.name == "push" }
        add("$name.tapToPush", mark.at - tapped)
        add("$name.readyRate", if (mark.fields["via"] == "ready") 1.0 else 0.0)
        return mark
    }

    private suspend fun event(name: String, before: Int): ShellMetric {
        while (true) {
            for (i in before until events.size) if (events[i].name == name) return events[i]
            delay(2)
        }
    }

    private suspend fun waitForSpare() {
        while (shell.status.run { warmSpareWebViews == 0 || warmSpareWebViews < spareWebViews }) delay(2)
    }

    private fun runs(section: String) = "all" in sections || section in sections

    private fun add(name: String, value: Double) {
        samples.getOrPut(name, ::mutableListOf) += value
    }

    /** Leaves the host time to read process memory from outside. */
    private suspend fun checkpoint(name: String) {
        File(files, "bench-mem-$name").writeText("")
        delay(5000)
    }

    private fun now() = System.currentTimeMillis().toDouble()
    // endregion
}

/** Sums how late frames arrive on the main thread. */
private class FrameMonitor : Choreographer.FrameCallback {
    private val frameMs = 1000.0 / 60
    private var last = 0L
    private var late = 0.0

    init {
        Choreographer.getInstance().postFrameCallback(this)
    }

    override fun doFrame(time: Long) {
        if (last != 0L) {
            val extra = (time - last) / 1e6 - frameMs
            if (extra > frameMs / 2) late += extra
        }
        last = time
        Choreographer.getInstance().postFrameCallback(this)
    }

    fun stop(): Double {
        Choreographer.getInstance().removeFrameCallback(this)
        return late
    }
}

/** Counts, about every 4 ms, which methods the main thread is in. */
private class MainThreadSampler {
    private val counts = HashMap<String, Int>()
    private var total = 0
    @Volatile private var isRunning = true
    private val main = Looper.getMainLooper().thread
    private val worker = thread {
        while (isRunning) {
            total++
            main.stackTrace.map { "${it.className}.${it.methodName}" }.distinct().forEach { counts.merge(it, 1, Int::plus) }
            Thread.sleep(4)
        }
    }

    /** The share of samples each method was somewhere on the stack, most first. */
    fun stop(): List<String> {
        isRunning = false
        worker.join()
        return listOf("samples $total") + counts.entries.sortedByDescending { it.value }.take(120).map { "${it.value * 100 / total}% ${it.key}" }
    }
}
