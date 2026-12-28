package com.example.mnwui.demo.uitests

import android.util.Log
import androidx.test.uiautomator.By
import org.junit.Assert.assertEquals
import org.junit.Test

/** Temporary: counts how often the client takes the tabs for hidden after the keyboard has closed. */
class StaleTabsTest : DemoTest() {
    @Test
    fun STALE_tabsAfterTheKeyboard() {
        launch()
        openItem("トートバッグ 1")
        var stale = 0
        repeat(50) { round ->
            device.findObject(By.clazz("android.widget.EditText")).click()
            eventually("keyboard did not open") { keyboardShown() }
            native("ラボ", 200)
            device.pressBack()
            if (native("ラボ", 4_000) == null) {
                stale++
                Log.i("TestRunner", "round $round stale")
                uiAutomation.clearCache()
            }
            eventually("keyboard did not close") { !keyboardShown() }
        }
        Log.i("TestRunner", "stale tabs in $stale of 50 rounds")
        assertEquals("stale tabs", 0, stale)
    }
}
