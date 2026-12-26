package com.example.mnwui.demo.uitests

import android.graphics.Bitmap
import android.util.Base64
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import kotlin.math.abs

/** Reads pixels of the screen. Rectangles use 0..1 of the screen. */
class Pixels(private val bitmap: Bitmap = capture()) {
    private fun luminances(left: Double, top: Double, width: Double, height: Double): List<Double> {
        val x0 = (left * bitmap.width).toInt()
        val y0 = (top * bitmap.height).toInt()
        val w = (width * bitmap.width).toInt()
        val h = (height * bitmap.height).toInt()
        val pixels = IntArray(w * h).also { bitmap.getPixels(it, 0, w, x0, y0, w, h) }
        return pixels.map { (0.299 * (it shr 16 and 255) + 0.587 * (it shr 8 and 255) + 0.114 * (it and 255)) / 255 }
    }

    fun meanLuminance(left: Double, top: Double, width: Double, height: Double) =
        luminances(left, top, width, height).average()

    /** Share of pixels that differ clearly from the most common shade, i.e. text and pictures. */
    fun inkRatio(left: Double, top: Double, width: Double, height: Double): Double {
        val shades = luminances(left, top, width, height).map { (it * 20).toInt() }
        val background = shades.groupingBy { it }.eachCount().maxBy { it.value }.key
        return shades.count { abs(it - background) > 4 }.toDouble() / shades.size
    }

    companion object {
        /** A small picture for the log, where recordings and screenshots cannot be opened. */
        fun dataUrl(): String {
            val screen = capture()
            val bytes = ByteArrayOutputStream()
            Bitmap.createScaledBitmap(screen, 240, 240 * screen.height / screen.width, true).compress(Bitmap.CompressFormat.JPEG, 50, bytes)
            return "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
        }

        fun capture(): Bitmap =
            InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
    }
}
