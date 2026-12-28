package dev.mnwui.compare.driver

import android.app.Activity
import android.app.Instrumentation
import android.app.UiAutomation
import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Point
import android.hardware.display.DisplayManager
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.os.Trace
import android.util.Base64
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

private const val SCALE = 4
/** A tenth of the full-width band. */
private const val ENOUGH = 300
private const val PRESS_MS = 80L
private const val MISSED_MS = 3000L

/**
 * Uses one app the way a person does and times what appears on the screen.
 * `component` is the app's activity; `mode` is `measure`, `launch` for one launch and its memory by kind,
 * `used` for the memory by kind while it is used, or `shots` for pictures of the three screens.
 * The answer is one line of JSON in the instrumentation's result.
 */
class Driver : Instrumentation() {
    private lateinit var arguments: Bundle
    private lateinit var automation: UiAutomation
    private lateinit var screen: Screen
    private val app by lazy { ComponentName.unflattenFromString(arguments.getString("component")!!)!! }
    /** Renderers of other apps' WebViews, running before this one started. */
    private var foreign = emptySet<String>()
    private var blankFrame: String? = null
    private val samples = sortedMapOf<String, MutableList<Double>>()

    override fun onCreate(arguments: Bundle) {
        super.onCreate(arguments)
        this.arguments = arguments
        start()
    }

    override fun onStart() {
        val result = Bundle()
        try {
            // An accessibility service changes how WebView apps work, so the driver must not look like one.
            automation = getUiAutomation(UiAutomation.FLAG_DONT_USE_ACCESSIBILITY)
            automation.adoptShellPermissionIdentity(
                "android.permission.CAPTURE_VIDEO_OUTPUT",
                "android.permission.START_ACTIVITIES_FROM_BACKGROUND",
            )
            val displays = context.getSystemService(DisplayManager::class.java)
            val size = Point().also { @Suppress("DEPRECATION") displays.getDisplay(0).getRealSize(it) }
            screen = Screen(displays, size.x / SCALE, size.y / SCALE, context.resources.displayMetrics.densityDpi / SCALE)
            val answer = when (arguments.getString("mode")) {
                "shots" -> shots()
                "launch" -> launchOnly()
                "used" -> usedOnly()
                else -> measure()
            }
            result.putString("answer", answer.toString())
        } catch (e: Throwable) {
            result.putString("error", e.stackTraceToString().replace('\n', '|'))
            result.putString("picture", runCatching { picture() }.getOrDefault(""))
        }
        shell("am force-stop ${app.packageName}")
        if (::screen.isInitialized) screen.close()
        finish(Activity.RESULT_OK, result)
    }

    private fun measure(): JSONObject {
        launch()
        val toDetail = tapPoint(Colour.ToDetail)
        val toLong = tapPoint(Colour.ToLong)
        Thread.sleep(3000)
        memory("home")

        repeat(6) {
            open("detail", toDetail)
            Thread.sleep(700)
            back("back")
            Thread.sleep(1500)
        }
        // Straight into the next screen again: while the last one is still leaving, and just after it left.
        for ((name, pause) in listOf("again" to 100L, "soon" to 400L)) {
            repeat(6) {
                open(name, toDetail, settles = false)
                Thread.sleep(600)
                back("$name.back", settles = false)
                Thread.sleep(pause)
            }
            quiet()
        }
        Thread.sleep(2000)
        memory("used")

        repeat(3) { round ->
            open("long", toLong)
            quiet()
            if (round == 0) {
                // The band leaves, so the rest of the list looks the same from here on.
                swipe()
                quiet()
                repeat(4) { fling() }
                blank()
                quiet()
                memory("long")
            }
            back(if (round == 0) "scrolledBack" else "longBack")
            Thread.sleep(1500)
        }

        firstTap(toDetail, launch(measured = false))
        samples["check.frameDelay"] = screen.delays
        return answer().put("blankFrame", blankFrame)
    }

    private fun launchOnly(): JSONObject {
        launch()
        Thread.sleep(3000)
        memory("home", detailed = true)
        return answer()
    }

    /** Between two collections memory only grows, so one look says more about when the last one was than about the app. */
    private fun usedOnly(): JSONObject {
        launch()
        val toDetail = tapPoint(Colour.ToDetail)
        Thread.sleep(3000)
        repeat(10) {
            repeat(4) {
                open("detail", toDetail)
                Thread.sleep(700)
                back("back")
                Thread.sleep(600)
            }
            memory("used", detailed = true)
        }
        for ((name, values) in samples.filterKeys { it.startsWith("memory.used.") }) {
            samples[name] = mutableListOf(values.average())
            samples[name.replace("used", "peak")] = mutableListOf(values.max())
        }
        return answer()
    }

    private fun answer() = JSONObject(samples.mapValues { (_, values) -> JSONArray(values.map { Math.round(it * 100) / 100.0 }) })

    // region Steps

    /** From asking for the app, with its process gone, to its first screen. Returns when it asked. */
    private fun launch(measured: Boolean = true): Long {
        shell("am force-stop ${app.packageName}")
        key(KeyEvent.KEYCODE_HOME)
        Thread.sleep(2500)
        foreign = renderers().toSet()
        screen.clear()
        val from = System.nanoTime()
        mark("launch.asked")
        context.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(app).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        // The launcher may have some red of its own, but not next to magenta.
        val shown = screen.first(from, 30_000) { home(it) && it[Colour.ToDetail].count > 0 } ?: error("the first screen never appeared")
        mark("launch.shown")
        add("launch.shown", from, shown.at)
        if (measured) screen.settle(from, quietMs = 800, same = ::identical)
        return from
    }

    /** For bench/launch/trace.py. */
    private fun mark(name: String) {
        Trace.beginSection(name)
        Trace.endSection()
    }

    /** A tap on the first screen as soon as it can be seen. */
    private fun firstTap(at: Point, launchedAt: Long) {
        val from = tap(at)
        val shown = shown(from, "firstTap.missed", ::opened) { tap(at) }
        add("firstTap.shown", from, shown)
        add("firstTap.sinceLaunch", launchedAt, shown)
    }

    private fun open(name: String, at: Point, settles: Boolean = true) {
        screen.clear()
        val from = tap(at)
        add("$name.shown", from, shown(from, "$name.missed", ::opened) { tap(at) })
        if (!settles) return
        val end = screen.settle(from) { a, b -> a[Colour.Opened].sameAs(b[Colour.Opened]) && a[Colour.Avatar].sameAs(b[Colour.Avatar]) }
        add("$name.settled", from, end)
        val rows = screen.latest[Colour.Avatar].count
        if (rows > 0) add("$name.filled", from, screen.since(from).first { it[Colour.Avatar].count >= rows * 0.9 }.at)
    }

    /** When a screen that [matches] showed. Input the app ignored counts as [MISSED_MS] and is repeated. */
    private fun shown(from: Long, missed: String, matches: (Frame) -> Boolean, repeatInput: () -> Long): Long {
        val seen = screen.first(from, MISSED_MS, matches)
        samples.getOrPut(missed) { mutableListOf() } += if (seen == null) 1.0 else 0.0
        if (seen != null) return seen.at
        screen.first(repeatInput(), 10_000, matches) ?: error("$missed: nothing happened the second time either")
        return from + MISSED_MS * 1_000_000
    }

    /** Ionic opens the long list where it was left, so the band may be out of view and only rows show. */
    private fun opened(frame: Frame) = frame[Colour.Opened].count >= ENOUGH || frame[Colour.Avatar].count >= ENOUGH

    private fun home(frame: Frame) = frame[Colour.Home].count >= ENOUGH

    private fun back(name: String, settles: Boolean = true) {
        screen.clear()
        val from = key(KeyEvent.KEYCODE_BACK)
        add("$name.shown", from, shown(from, "$name.missed", ::home) { key(KeyEvent.KEYCODE_BACK) })
        if (settles) add("$name.settled", from, screen.settle(from) { a, b -> a[Colour.Home].sameAs(b[Colour.Home]) })
    }

    /** How evenly frames come while a flung list is still fast. */
    private fun fling() {
        screen.clear()
        val from = swipe()
        Thread.sleep(800)
        val moves = screen.since(from).filter { it.at < from + 700_000_000 }.zipWithNext().filter { (a, b) -> a.hash != b.hash }.map { it.second.at }
        val steps = moves.zipWithNext { a, b -> (b - a) / 1e6 }
        if (steps.isNotEmpty()) {
            samples.getOrPut("scroll.fps") { mutableListOf() } += 1000 / steps.average()
            samples.getOrPut("scroll.worstMs") { mutableListOf() } += steps.max()
        }
        quiet()
    }

    /** Four quick flings in a row, and how much of the list had no rows in it, in percent. */
    private fun blank() {
        val rest = screen.latest.gaps
        // The first and last gaps are the bars around the list.
        val top = rest.first().last
        val bottom = rest.last().first
        val normal = rest.drop(1).dropLast(1).maxOf { it.count() }
        screen.clear()
        screen.keepsPixels = true
        val from = System.nanoTime()
        repeat(4) {
            swipe()
            Thread.sleep(200)
        }
        Thread.sleep(600)
        screen.keepsPixels = false
        val frames = screen.since(from)
        val shares = frames.map { frame ->
            frame.gaps.sumOf { gap ->
                val size = minOf(gap.last, bottom) - maxOf(gap.first, top) + 1
                if (size > normal * 1.5) size - normal else 0
            } * 100.0 / (bottom - top)
        }
        samples["scroll.blankPercent"] = mutableListOf(shares.average())
        samples["scroll.blankWorstPercent"] = mutableListOf(shares.max())
        blankFrame = frames[shares.indexOf(shares.max())].pixels?.let { encode(screen.bitmap(it)) }
    }

    /** PSS in MB of the app, plus the renderer Android starts for its WebViews. */
    private fun memory(point: String, detailed: Boolean = false) {
        fun pss(process: String, pids: List<String>): Double {
            val reports = pids.map { shell("dumpsys meminfo $it").substringAfter("App Summary") }
            fun sum(kind: String) = reports.sumOf { Regex("$kind:\\s*(\\d+)").find(it)?.groupValues?.get(1)?.toDouble() ?: 0.0 } / 1024
            if (detailed) {
                for (kind in listOf("Java Heap", "Native Heap", "Code", "Stack", "Graphics", "Private Other", "System")) {
                    samples.getOrPut("memory.$point.$process.$kind") { mutableListOf() } += sum(kind)
                }
            }
            return sum("TOTAL PSS")
        }
        val own = pss("app", processes { it.startsWith(app.packageName) })
        val renderer = pss("renderer", renderers() - foreign)
        for ((process, size) in listOf("app" to own, "renderer" to renderer, "total" to own + renderer)) {
            samples.getOrPut("memory.$point.$process") { mutableListOf() } += size
        }
    }

    private fun renderers() = processes { "sandboxed_process" in it }

    private fun processes(matches: (String) -> Boolean) =
        shell("ps -A -o PID,NAME").lines().map { it.trim().split(Regex("\\s+"), 2) }.filter { it.size == 2 && matches(it[1]) }.map { it[0] }

    private fun shots(): JSONObject {
        val shots = JSONObject()
        fun shot(name: String) {
            quiet()
            Thread.sleep(1000)
            shots.put(name, picture())
        }
        launch()
        val toDetail = tapPoint(Colour.ToDetail)
        val toLong = tapPoint(Colour.ToLong)
        shot("home")
        open("detail", toDetail)
        shot("detail")
        back("back")
        Thread.sleep(1500)
        open("long", toLong)
        shot("long")
        return shots
    }

    /** The screen at half its size, as WebP in Base64. */
    private fun picture(): String {
        val full = automation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
        return encode(Bitmap.createScaledBitmap(full, full.width / 2, full.height / 2, true))
    }

    private fun encode(bitmap: Bitmap): String {
        val bytes = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.WEBP_LOSSY, 70, bytes)
        return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
    }

    // endregion
    // region Input

    /** Returns when the finger left the screen. */
    private fun tap(at: Point): Long {
        val down = SystemClock.uptimeMillis()
        touch(MotionEvent.ACTION_DOWN, down, at.x.toFloat(), at.y.toFloat())
        Thread.sleep(PRESS_MS)
        val up = System.nanoTime()
        touch(MotionEvent.ACTION_UP, down, at.x.toFloat(), at.y.toFloat())
        return up
    }

    /** The same finger movement for every app: half the screen in 96 ms. */
    private fun swipe(): Long {
        val metrics = context.resources.displayMetrics
        val x = metrics.widthPixels * 0.6f
        val height = metrics.heightPixels
        val down = SystemClock.uptimeMillis()
        touch(MotionEvent.ACTION_DOWN, down, x, height * 0.8f)
        for (step in 1..12) {
            // Explicit times keep the speed the same when the machine is slow.
            SystemClock.sleep(maxOf(0, down + step * 8L - SystemClock.uptimeMillis()))
            touch(MotionEvent.ACTION_MOVE, down, x, height * (0.8f - 0.5f * step / 12), down + step * 8L)
        }
        val up = System.nanoTime()
        touch(MotionEvent.ACTION_UP, down, x, height * 0.3f, down + 97)
        return up
    }

    private fun touch(action: Int, down: Long, x: Float, y: Float, at: Long = SystemClock.uptimeMillis()) {
        val event = MotionEvent.obtain(down, at, action, x, y, 0)
        event.source = InputDevice.SOURCE_TOUCHSCREEN
        automation.injectInputEvent(event, false)
        event.recycle()
    }

    private fun key(code: Int): Long {
        // Android drops key events that look old, so the times have to be real.
        val down = SystemClock.uptimeMillis()
        automation.injectInputEvent(KeyEvent(down, down, KeyEvent.ACTION_DOWN, code, 0), true)
        val up = System.nanoTime()
        automation.injectInputEvent(KeyEvent(down, SystemClock.uptimeMillis(), KeyEvent.ACTION_UP, code, 0), false)
        return up
    }

    // endregion

    private operator fun Frame.get(colour: Colour) = marks[colour.ordinal]

    private fun identical(a: Frame, b: Frame) = a.hash == b.hash

    private fun quiet() {
        screen.settle(System.nanoTime(), same = ::identical)
    }

    /** Beside the mark, on the row's text. */
    private fun tapPoint(colour: Colour) = screen.latest[colour].center.let { Point((it.x + 40) * SCALE, it.y * SCALE) }

    private fun add(name: String, from: Long, to: Long) {
        samples.getOrPut(name) { mutableListOf() } += (to - from) / 1e6
    }

    private fun shell(command: String) =
        ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand(command)).use { it.readBytes().decodeToString() }
}
