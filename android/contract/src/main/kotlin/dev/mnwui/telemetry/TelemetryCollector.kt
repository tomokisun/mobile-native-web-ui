package dev.mnwui.telemetry

import dev.mnwui.contract.InternalMnwuiApi
import org.json.JSONObject

/**
 * Adds up metric events. Only fields named here get into a report, so a new field of an event stays on the device
 * until someone decides otherwise. iOS has the same rules; packages/bridge/fixtures/telemetry.json tests both.
 */
@InternalMnwuiApi
class TelemetryCollector(
    private val marks: Set<String>, private val includeErrorMessages: Boolean,
    /** When the first report starts, in epoch milliseconds. */
    private var start: Double,
) {
    private data class Series(val name: String, val attributes: Map<String, String>)
    private data class ErrorKey(val type: String, val route: String?, val stack: List<String>)
    private class Values(val buckets: IntArray = IntArray(TelemetryReport.BOUNDS.size + 1), var sum: Double = 0.0, var min: Double = Double.MAX_VALUE, var max: Double = 0.0)
    private class Seen(val message: String?, var count: Int = 0, var lastAt: Double = 0.0)

    private val counts = LinkedHashMap<Series, Int>()
    private val timings = LinkedHashMap<Series, Values>()
    private val errors = LinkedHashMap<ErrorKey, Seen>()

    val isEmpty: Boolean get() = counts.isEmpty() && timings.isEmpty()

    fun record(name: String, at: Double, fields: Map<String, Any?>) {
        val route = fields["route"] as? String
        if ("data" in fields) {
            // The name and the data come from the app's own `mark()`.
            if (name !in marks) return
            val ms = ((fields["data"] as? JSONObject)?.opt("ms") as? Number)?.toDouble()
            if (ms == null) count("mnwui.mark", "mark" to name) else time(ms, "mnwui.mark.duration", "mark" to name)
            return
        }
        when (name) {
            "launch.firstReady" -> time(fields.number("ms"), "mnwui.launch.duration", "ok" to fields["ok"])
            "push" -> {
                val sinceTap = fields.number("tapToPush")
                val tapped = sinceTap != null && sinceTap >= 0
                time(
                    if (tapped) sinceTap else fields.number("nativeToPush"), "mnwui.push.duration",
                    "route" to route, "presentation" to fields["presentation"], "via" to fields["via"], "spare_hit" to fields["spareHit"],
                    "start" to if (tapped) "tap" else "app",
                )
            }
            "screen.render", "screen.restore" -> time(
                fields.number("ms"), "mnwui.screen.render.duration",
                "route" to route, "spare_hit" to fields["hit"], "restored" to (name == "screen.restore"),
            )
            "screen.recover" -> count("mnwui.screen.recovered", "route" to route, "visible" to fields["visible"])
            "screen.failed" -> {
                count("mnwui.screen.failed", "route" to route, "reason" to fields["reason"])
                if (fields["error"] != null) error(at, route, fields)
            }
            "webview.terminated" -> count("mnwui.webview.terminated")
            "webview.loadFailed" -> count("mnwui.webview.load_failed")
            "app.memoryWarning" -> count("mnwui.memory_warning")
            "update" -> count("mnwui.update.check", "result" to (fields["result"] ?: "error"), "reason" to fields["reason"])
            "update.reverted" -> count("mnwui.update.reverted")
            "runtime.error" -> error(at, route, fields)
        }
    }

    /** Returns what was added up since the last call, or null when there is nothing. */
    fun take(resource: Map<String, String>, now: Double): TelemetryReport? {
        if (isEmpty) return null
        val report = TelemetryReport(
            // The clock can be set back.
            resource, minOf(start, now), now,
            counts.map { (series, value) -> TelemetryReport.Count(series.name, series.attributes, value) },
            timings.map { (series, values) ->
                TelemetryReport.Timing(series.name, series.attributes, values.buckets.sum(), values.sum, values.min, values.max, values.buckets.toList())
            },
            errors.map { (key, seen) -> TelemetryReport.ScriptError(key.type, key.route, key.stack, seen.message, seen.count, seen.lastAt) },
        )
        start = now
        counts.clear()
        timings.clear()
        errors.clear()
        return report
    }

    private fun count(name: String, vararg attributes: Pair<String, Any?>) {
        counts.merge(series(name, attributes), 1, Int::plus)
    }

    private fun time(ms: Double?, name: String, vararg attributes: Pair<String, Any?>) {
        if (ms == null || !ms.isFinite() || ms < 0) return
        val values = timings.getOrPut(series(name, attributes), ::Values)
        val bucket = TelemetryReport.BOUNDS.indexOfFirst { ms <= it }
        values.buckets[if (bucket < 0) TelemetryReport.BOUNDS.size else bucket]++
        values.sum += ms
        values.min = minOf(values.min, ms)
        values.max = maxOf(values.max, ms)
    }

    private fun error(at: Double, route: String?, fields: Map<String, Any?>) {
        val type = (fields["error"] as? String)?.takeIf(TYPE::matches) ?: "Error"
        count("mnwui.runtime.error", "route" to route, "type" to type)
        val message = fields["message"] as? String ?: ""
        val key = ErrorKey(type, route, frames(fields["stack"] as? String ?: "", message))
        if (key !in errors && errors.size == MAX_ERRORS) return
        val seen = errors.getOrPut(key) { Seen(message.take(MAX_MESSAGE).takeIf { includeErrorMessages }) }
        seen.count++
        seen.lastAt = at
    }

    private fun series(name: String, attributes: Array<out Pair<String, Any?>>) =
        Series(name, attributes.mapNotNull { (key, value) -> value?.let { key to it.toString() } }.toMap())

    private fun Map<String, Any?>.number(name: String) = (this[name] as? Number)?.toDouble()

    companion object {
        private const val MAX_ERRORS = 50
        private const val MAX_FRAMES = 20
        private const val MAX_MESSAGE = 500
        private val TYPE = Regex("""[A-Za-z_$][\w$]{0,63}""")
        private val FUNCTION = Regex("""[\w$.<>\[\] /*\-]{1,100}""")

        /** Chromium writes `at load (https://host/assets/a.js:1:2)`, WebKit `load@mnwui://app/assets/a.js:1:2`. */
        private val FRAME = Regex(
            """(?:at (?:async )?(?:(.+?) \()?|(.*?)@)(?:https?|mnwui)://[^/\s]+/([^\s?#:]+\.(?:js|mjs|jsx|ts|tsx|html))(?:[?#][^\s:]*)?:(\d+):(\d+)\)?""",
        )

        /** Keeps where the code was and drops the rest. Chromium starts a stack with the message. */
        internal fun frames(stack: String, message: String): List<String> =
            (if (message.isEmpty()) stack else stack.replaceFirst(message, "")).lineSequence().mapNotNull { FRAME.matchEntire(it.trim()) }.take(MAX_FRAMES).map {
                val (chromium, webkit, file, line, column) = it.destructured
                val name = chromium.ifEmpty { webkit }
                "${if (FUNCTION.matches(name)) name else "?"} ($file:$line:$column)"
            }.toList()
    }
}
