package com.example.mnwui.demo.uitests

import android.os.SystemClock
import android.util.Log
import android.view.InputDevice
import android.view.MotionEvent
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test

class LostTapTest : DemoTest() {
    @Test
    fun pressesByLength() {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        repeat(3) {
            for (held in listOf(0L, 100L, 300L, 500L, 700L, 1_200L)) {
                Log.i("LOSTTAP", "begin $held pause=0")
                launch()
                val center = expect("トートバッグ 1", 30_000).visibleCenter
                Thread.sleep(8_000)
                val down = SystemClock.uptimeMillis()
                for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
                    val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, center.x.toFloat(), center.y.toFloat(), 0)
                    event.source = InputDevice.SOURCE_TOUCHSCREEN
                    automation.injectInputEvent(event, true)
                    event.recycle()
                    if (action == MotionEvent.ACTION_DOWN) SystemClock.sleep(held)
                }
                val opened = native("トートバッグ 1", 4_000) { it.visibleCenter.y < height / 2 } != null
                val row = if (opened) null else find("トートバッグ 1", 1_000)
                Log.i("LOSTTAP", "result $held ${if (opened) "ok" else "lost"} rowFocused=${row?.isFocused} rowParentFocused=${row?.parent?.isFocused}")
                stop()
            }
        }
        Log.i("LOSTTAP", "total done")
    }
}
