package com.example.mnwui.poc

import android.os.Debug
import android.os.Trace
import android.util.Log
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Records measurement marks for docs/phase0-poc-plan.md to Logcat, systrace and an in-memory log
 * exported as CSV. Call from the main thread.
 */
object Metrics {
    private const val TAG = "MNWUIMetrics"

    class Mark(val at: Double, val name: String, val fields: Map<String, Any?>)

    val marks = mutableListOf<Mark>()

    /** Epoch milliseconds, comparable with `performance.timeOrigin + performance.now()` in the web runtime. */
    fun now(): Double = System.currentTimeMillis().toDouble()

    fun mark(name: String, vararg fields: Pair<String, Any?>) = mark(name, fields.toMap())

    /**
     * Debug.getPss() walks /proc smaps and can block the main thread for ~100ms with WebViews
     * loaded, so memory is sampled only for marks that ask for it ([withMemory]).
     */
    fun mark(name: String, fields: Map<String, Any?>, withMemory: Boolean = false) {
        val all = if (withMemory) fields + ("footprintMB" to footprintMB()) else fields
        marks += Mark(now(), name, all)
        Trace.beginSection("mark:$name"); Trace.endSection()
        Log.d(TAG, "$name $all")
    }

    /** This app's PSS in MB. The WebView renderer is a separate process sampled with dumpsys. */
    fun footprintMB(): Double = Math.round(Debug.getPss() / 1024.0 * 10) / 10.0

    fun exportCsv(dir: File, fixedName: String? = null): File {
        val keys = marks.flatMap { it.fields.keys }.toSortedSet().toList()
        val lines = mutableListOf((listOf("at", "name") + keys).joinToString(","))
        for (mark in marks) {
            val values = keys.map { key -> mark.fields[key]?.let { escape(it.toString()) } ?: "" }
            lines += (listOf(String.format(Locale.US, "%.3f", mark.at), mark.name) + values).joinToString(",")
        }
        val stamp = SimpleDateFormat("yyyy-MM-dd'T'HH-mm-ss", Locale.US).format(Date())
        val file = File(dir, fixedName ?: "metrics-${android.os.Build.MODEL.replace(' ', '_')}-$stamp.csv")
        file.writeText(lines.joinToString("\n"))
        return file
    }

    private fun escape(value: String) =
        if (value.contains(',') || value.contains('"')) "\"" + value.replace("\"", "\"\"") + "\"" else value
}
