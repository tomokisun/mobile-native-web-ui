package dev.mnwui

import com.sun.net.httpserver.HttpServer
import dev.mnwui.telemetry.OtlpExporter
import dev.mnwui.telemetry.Telemetry
import dev.mnwui.telemetry.TelemetryCollector
import dev.mnwui.telemetry.TelemetryConfiguration
import dev.mnwui.telemetry.TelemetryReport
import dev.mnwui.telemetry.UndeliverableReportException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import kotlin.test.Test
import kotlin.time.Duration.Companion.seconds
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class TelemetryTest {
    private val fixture = JSONObject(File(System.getProperty("fixtures"), "telemetry.json").readText())

    private fun report(includeErrorMessages: Boolean = false): TelemetryReport {
        val collector = TelemetryCollector(fixture.getJSONArray("marks").map { it as String }.toSet(), includeErrorMessages, fixture.getDouble("start"))
        fixture.getJSONArray("events").forEach { event ->
            event as JSONObject
            val fields = event.getJSONObject("fields")
            collector.record(event.getString("name"), event.getDouble("at"), fields.keySet().associateWith { key -> fields.get(key).takeUnless { it == JSONObject.NULL } })
        }
        return collector.take(fixture.getJSONObject("resource").toMap().mapValues { it.value as String }, fixture.getDouble("end"))!!
            .also { assertNull(collector.take(emptyMap(), 0.0)) }
    }

    @Test
    fun reportsMatchTheSharedFixture() {
        val report = report()
        System.getenv("TELEMETRY_OUT")?.let { File(it).writeText(JSONObject().put("metrics", OtlpExporter.metrics(report)).put("logs", OtlpExporter.logs(report)).toString(2)) }
        assertSame(fixture.getJSONObject("metrics"), OtlpExporter.metrics(report))
        assertSame(fixture.getJSONObject("logs"), OtlpExporter.logs(report))
    }

    private fun assertSame(expected: JSONObject, actual: JSONObject) =
        assertTrue(expected.similar(JSONObject(actual.toString())), "expected ${expected.toString(2)}\nbut was ${actual.toString(2)}")

    @Test
    fun nothingPersonalIsReported() {
        val sent = report().let { "${OtlpExporter.metrics(it)}${OtlpExporter.logs(it)}" }
        for (secret in listOf("taro", "hanako", "s3cret", "evil", "example.com/")) assertFalse(secret in sent, secret)
    }

    @Test
    fun messagesAreOptIn() {
        assertEquals(listOf<String?>(null, null, null), report().errors.map { it.message })
        assertEquals(listOf<String?>("bad: taro", "taro at x (https://evil.example/taro.js:1:1)\nis not a function", "taro"), report(includeErrorMessages = true).errors.map { it.message })
    }

    @Test
    fun reportsWaitForTheIntervalAndSurviveBeingOffline() = runTest {
        var isOnline = false
        var now = 0.0
        val sent = mutableListOf<TelemetryReport>()
        val telemetry = Telemetry(
            TelemetryConfiguration(send = { if (isOnline) sent += it else throw IOException("offline") }, attributes = mapOf("tier" to "beta"), interval = 1.seconds),
            mapOf("os.name" to "test"), this, { now }, {},
        )
        fun warn() = telemetry.record("app.memoryWarning", now, emptyMap())
        warn()
        warn()
        advanceTimeBy(1_001)
        assertEquals(0, sent.size)
        isOnline = true
        warn()
        runCurrent()
        assertEquals(0, sent.size, "waits for the interval")
        telemetry.flush()
        runCurrent()
        assertEquals(listOf(2, 1), sent.map { it.counts.single().value }, "oldest first")
        assertEquals(mapOf("os.name" to "test", "tier" to "beta"), sent[0].resource)

        isOnline = false
        repeat(12) {
            now = it + 1.0
            warn()
            telemetry.flush()
            runCurrent()
        }
        isOnline = true
        telemetry.flush()
        runCurrent()
        assertEquals((3..12).map(Int::toDouble), sent.drop(2).map { it.end }, "keeps the newest ten")
    }

    @Test
    fun aRefusedReportDoesNotHoldUpTheNext() = runTest {
        var now = 0.0
        val tried = mutableListOf<Double>()
        val warnings = mutableListOf<String>()
        val telemetry = Telemetry(TelemetryConfiguration({ tried += it.end; throw UndeliverableReportException("400") }), emptyMap(), this, { now }, warnings::add)
        repeat(2) {
            now++
            telemetry.record("app.memoryWarning", now, emptyMap())
            telemetry.flush()
        }
        runCurrent()
        assertEquals(listOf(1.0, 2.0), tried)
        assertEquals(2, warnings.size)
    }

    @Test
    fun exporterPostsBothSignalsAndNeverRepeatsOne() {
        val requests = mutableListOf<String>()
        var logStatus = 503
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            val body = JSONObject(exchange.requestBody.readBytes().decodeToString())
            requests += "${exchange.requestURI} ${exchange.requestHeaders.getFirst("api-key")} ${body.keySet()}"
            exchange.sendResponseHeaders(if (exchange.requestURI.path.endsWith("logs")) logStatus else 200, -1)
            exchange.close()
        }
        server.start()
        try {
            val exporter = OtlpExporter("http://127.0.0.1:${server.address.port}/otlp/", mapOf("api-key" to "k"))
            val report = report()
            runBlocking {
                assertFailsWith<IOException> { exporter.send(report) }
                logStatus = 200
                exporter.send(report)
                logStatus = 401
                assertFailsWith<UndeliverableReportException> { exporter.send(report()) }
            }
            val (metrics, logs) = "/otlp/v1/metrics k [resourceMetrics]" to "/otlp/v1/logs k [resourceLogs]"
            assertEquals(listOf(metrics, logs, logs, metrics, logs), requests)
        } finally {
            server.stop(0)
        }
    }
}
