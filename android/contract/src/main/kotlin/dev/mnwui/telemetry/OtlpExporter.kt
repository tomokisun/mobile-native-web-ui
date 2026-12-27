package dev.mnwui.telemetry

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI

/**
 * Sends reports as OTLP/HTTP JSON, which OpenTelemetry Collectors and most monitoring services take.
 * Metrics go to `<endpoint>/v1/metrics` and errors, as log records, to `<endpoint>/v1/logs`.
 */
class OtlpExporter(endpoint: String, private val headers: Map<String, String> = emptyMap()) {
    private val base = endpoint.trimEnd('/')

    /** Its metrics arrived but its errors did not, so the next try must not count the metrics twice. */
    private var halfSent: TelemetryReport? = null

    /** Handles one report at a time. */
    suspend fun send(report: TelemetryReport): Unit = withContext(Dispatchers.IO) {
        if (halfSent !== report) post("metrics", metrics(report))
        if (report.errors.isNotEmpty()) {
            halfSent = report
            post("logs", logs(report))
        }
        halfSent = null
    }

    private fun post(signal: String, body: JSONObject) {
        val connection = URI("$base/v1/$signal").toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            headers.forEach(connection::setRequestProperty)
            connection.outputStream.use { it.write(body.toString().toByteArray()) }
            val status = connection.responseCode
            if (status in 200..299) return
            val message = "$status from $base/v1/$signal"
            throw if (status in 400..499 && status != 408 && status != 429) UndeliverableReportException(message) else IOException(message)
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        private const val TIMEOUT_MS = 10_000
        private const val DELTA = 1
        private const val SEVERITY_ERROR = 17

        internal fun metrics(report: TelemetryReport): JSONObject {
            val span = JSONObject().put("startTimeUnixNano", nanos(report.start)).put("timeUnixNano", nanos(report.end))
            fun point(attributes: Map<String, String>) = JSONObject(span.toString()).put("attributes", attributes(attributes))
            val counts = report.counts.groupBy { it.name }.map { (name, series) ->
                val points = series.map { point(it.attributes).put("asInt", "${it.value}") }
                JSONObject().put("name", name).put("unit", "1")
                    .put("sum", JSONObject().put("aggregationTemporality", DELTA).put("isMonotonic", true).put("dataPoints", JSONArray(points)))
            }
            val timings = report.timings.groupBy { it.name }.map { (name, series) ->
                val points = series.map {
                    point(it.attributes).put("count", "${it.count}").put("sum", it.sum).put("min", it.min).put("max", it.max)
                        .put("explicitBounds", JSONArray(TelemetryReport.BOUNDS)).put("bucketCounts", JSONArray(it.buckets.map(Int::toString)))
                }
                JSONObject().put("name", name).put("unit", "ms")
                    .put("histogram", JSONObject().put("aggregationTemporality", DELTA).put("dataPoints", JSONArray(points)))
            }
            return envelope(report, "resourceMetrics", "scopeMetrics", "metrics", counts + timings)
        }

        internal fun logs(report: TelemetryReport): JSONObject = envelope(
            report, "resourceLogs", "scopeLogs", "logRecords",
            report.errors.map {
                val attributes = mapOf(
                    "exception.type" to it.type, "exception.message" to it.message, "exception.stacktrace" to it.stack.joinToString("\n"),
                    "route" to it.route, "count" to "${it.count}",
                )
                JSONObject().put("timeUnixNano", nanos(it.lastAt)).put("severityNumber", SEVERITY_ERROR).put("severityText", "ERROR")
                    .put("body", JSONObject().put("stringValue", it.type))
                    .put("attributes", attributes(attributes))
            },
        )

        private fun envelope(report: TelemetryReport, resources: String, scopes: String, items: String, values: List<JSONObject>): JSONObject {
            val scope = JSONObject().put("scope", JSONObject().put("name", "mnwui")).put(items, JSONArray(values))
            val resource = JSONObject().put("resource", JSONObject().put("attributes", attributes(report.resource))).put(scopes, JSONArray(listOf(scope)))
            return JSONObject().put(resources, JSONArray(listOf(resource)))
        }

        private fun attributes(values: Map<String, String?>) = JSONArray(
            values.toSortedMap().mapNotNull { (key, value) ->
                value?.let { JSONObject().put("key", key).put("value", JSONObject().put("stringValue", it)) }
            },
        )

        /** A double cannot hold today's date in nanoseconds. */
        private fun nanos(ms: Double) = "${ms.toLong()}000000"
    }
}
