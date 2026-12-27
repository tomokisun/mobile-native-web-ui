package com.example.mnwui.demo.uitests

import android.util.Log
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Test

class LostTapTest : DemoTest() {
    @Test
    fun tapsAfterLaunch() {
        val random = Random(System.nanoTime())
        var lost = 0
        var round = 0
        val until = System.currentTimeMillis() + 9 * 60_000
        while (System.currentTimeMillis() < until) {
            round++
            // Half of them as the other tests do it, at once.
            val pause = if (round % 2 == 0) 0 else random.nextLong(0, 1_000)
            Log.i("LOSTTAP", "begin $round pause=$pause")
            val opened = runCatching {
                launch()
                val row = expect("トートバッグ 1", 30_000)
                Thread.sleep(pause)
                row.click()
                Log.i("LOSTTAP", "clicked")
                native("トートバッグ 1", 10_000) { it.visibleCenter.y < height / 2 } != null
            }.onFailure { Log.i("LOSTTAP", "broke $it") }.getOrNull()
            if (opened == false) lost++
            Log.i("LOSTTAP", "result $round ${when (opened) { true -> "ok"; false -> "lost"; null -> "broke" }} pause=$pause state=${runCatching { debug("state") }.getOrNull()}")
            stop()
        }
        Log.i("LOSTTAP", "total lost=$lost of $round")
        assertEquals("lost of $round", 0, lost)
    }
}
