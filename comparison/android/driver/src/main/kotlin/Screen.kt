package dev.mnwui.compare.driver

import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.graphics.Point
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import java.nio.ByteBuffer
import kotlin.math.abs

/** Where the pixels of one mark colour are, in mirror pixels. */
class Mark(val count: Int, val left: Int, val top: Int, val right: Int, val bottom: Int) {
    val center get() = Point((left + right) / 2, (top + bottom) / 2)
    fun sameAs(other: Mark) = count == other.count && left == other.left && top == other.top && right == other.right && bottom == other.bottom
}

/** One frame the display showed. [gaps] are the runs of rows without an avatar, as top to bottom. */
class Frame(val at: Long, val marks: List<Mark>, val hash: Int, val gaps: List<IntRange>, val pixels: IntArray?)

enum class Colour(val rgb: Int) { Home(0b100), Opened(0b110), ToDetail(0b101), ToLong(0b010), Avatar(0b011) }

/**
 * Receives every frame the display shows, through a mirror a quarter of its size.
 * It sees what the user sees, whatever draws it, and needs nothing inside the measured app.
 */
class Screen(displays: DisplayManager, private val width: Int, private val height: Int, density: Int) {
    private val frames = ArrayList<Frame>()
    private val thread = HandlerThread("screen", Thread.MAX_PRIORITY).apply { start() }
    private val reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 8)
    /** How long after being shown the frames arrive here; a check on the timestamps. */
    val delays = ArrayList<Double>()

    private val display: VirtualDisplay
    /** Whether frames keep their picture, for [bitmap]. */
    @Volatile var keepsPixels = false

    init {
        reader.setOnImageAvailableListener({
            while (true) {
                val image = reader.acquireNextImage() ?: break
                val now = System.nanoTime()
                image.use {
                    // Both clocks are CLOCK_MONOTONIC.
                    val shown = it.timestamp.takeIf { at -> abs(now - at) < 1_000_000_000 } ?: now
                    val frame = read(it.planes[0].buffer, it.planes[0].rowStride, shown)
                    synchronized(frames) {
                        delays += (now - shown) / 1e6
                        frames += frame
                        (frames as Object).notifyAll()
                    }
                }
            }
        }, Handler(thread.looper))
        display = displays.createVirtualDisplay("driver", width, height, density, reader.surface, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR)
    }

    private fun read(buffer: ByteBuffer, stride: Int, at: Long): Frame {
        val pixels = ByteArray(buffer.remaining()).also(buffer::get)
        val counts = IntArray(8)
        val left = IntArray(8) { width }
        val right = IntArray(8)
        val top = IntArray(8) { height }
        val bottom = IntArray(8)
        val avatarRows = BooleanArray(height)
        val picture = if (keepsPixels) IntArray(width * height) else null
        var hash = 17
        for (y in 0 until height) {
            var i = y * stride
            var avatars = 0
            for (x in 0 until width) {
                val r = pixels[i].toInt() and 255
                val g = pixels[i + 1].toInt() and 255
                val b = pixels[i + 2].toInt() and 255
                i += 4
                val rgb = r shl 16 or (g shl 8) or b
                hash = hash * 31 + rgb
                picture?.set(y * width + x, rgb or (255 shl 24))
                if ((r in 71..184) || (g in 71..184) || (b in 71..184)) continue
                val c = (if (r > 184) 4 else 0) or (if (g > 184) 2 else 0) or (if (b > 184) 1 else 0)
                counts[c]++
                if (x < left[c]) left[c] = x
                if (x > right[c]) right[c] = x
                if (y < top[c]) top[c] = y
                if (y > bottom[c]) bottom[c] = y
                if (c == Colour.Avatar.rgb) avatars++
            }
            avatarRows[y] = avatars >= 8
        }
        val gaps = ArrayList<IntRange>()
        var start = 0
        for (y in 0..height) if (y == height || avatarRows[y]) {
            if (y > start) gaps += start until y
            start = y + 1
        }
        return Frame(at, Colour.entries.map { Mark(counts[it.rgb], left[it.rgb], top[it.rgb], right[it.rgb], bottom[it.rgb]) }, hash, gaps, picture)
    }

    fun bitmap(pixels: IntArray): Bitmap = Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)

    fun close() {
        display.release()
        thread.quitSafely()
        thread.join()
        reader.close()
    }

    val latest get() = synchronized(frames) { frames.last() }

    fun since(at: Long) = synchronized(frames) { frames.filter { it.at >= at } }

    fun clear() = synchronized(frames) { frames.subList(0, maxOf(0, frames.size - 1)).clear() }

    /** The first frame shown after [from] that matches, or null after [timeoutMs]. */
    fun first(from: Long, timeoutMs: Long, matches: (Frame) -> Boolean): Frame? {
        val deadline = from + timeoutMs * 1_000_000
        var next = 0
        synchronized(frames) {
            while (true) {
                while (next < frames.size) frames[next++].let { if (it.at >= from && matches(it)) return it }
                val left = (deadline - System.nanoTime()) / 1_000_000
                if (left <= 0) return null
                (frames as Object).wait(left)
            }
        }
    }

    /** Waits until nothing [of] the frame has changed for [quietMs], and returns when it last did. */
    fun settle(from: Long, quietMs: Long = 400, timeoutMs: Long = 6000, same: (Frame, Frame) -> Boolean): Long {
        while (true) {
            val seen = since(from)
            var last = from
            for (i in 1 until seen.size) if (!same(seen[i - 1], seen[i])) last = seen[i].at
            val now = System.nanoTime()
            if (now - last > quietMs * 1_000_000 || now - from > timeoutMs * 1_000_000) return last
            Thread.sleep(50)
        }
    }
}
