package dev.mnwui.telemetry

/** What happened in one stretch of time, added up. It holds route patterns instead of URLs, and nothing that tells users apart. */
class TelemetryReport(
    /** About the app and the device, by OpenTelemetry name: `service.version`, `os.version`, `mnwui.bundle.version`. */
    val resource: Map<String, String>,
    /** Epoch milliseconds. */
    val start: Double,
    val end: Double,
    val counts: List<Count>,
    val timings: List<Timing>,
    val errors: List<ScriptError>,
) {
    class Count(val name: String, val attributes: Map<String, String>, val value: Int)

    /** Milliseconds as a histogram, so percentiles can be taken over many devices. */
    class Timing(
        val name: String, val attributes: Map<String, String>, val count: Int, val sum: Double, val min: Double, val max: Double,
        /** `buckets[i]` counts the values up to `BOUNDS[i]`; the last one counts the rest. */
        val buckets: List<Int>,
    )

    class ScriptError(
        /** Such as `TypeError`. */
        val type: String,
        val route: String?,
        /** Innermost first: `load (assets/items-3f2a.js:1:234)`. */
        val stack: List<String>,
        /** Null unless `includeErrorMessages` is on. */
        val message: String?,
        val count: Int,
        val lastAt: Double,
    )

    companion object {
        val BOUNDS = listOf(10, 20, 35, 50, 75, 100, 150, 200, 300, 500, 750, 1_000, 2_000, 5_000, 10_000)
    }
}
