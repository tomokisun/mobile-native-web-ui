package dev.mnwui.telemetry

import dev.mnwui.contract.InternalMnwuiApi
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes

/** Adds up what happens in the app and hands it to [send]. Without it nothing leaves the device. */
class TelemetryConfiguration(
    /** Delivers a report, for example `OtlpExporter(endpoint)::send`. When it throws, the report is tried again later. */
    val send: suspend (TelemetryReport) -> Unit,
    /** Added to every report, for example `deployment.environment.name`. Do not put anything about the user here. */
    val attributes: Map<String, String> = emptyMap(),
    /** Reports go out this often while something happens, and when the app leaves the screen. */
    val interval: Duration = 1.minutes,
    /** Names of the app's own `mark()` events to include. Of their data only a numeric `ms` is used. */
    val marks: Set<String> = emptySet(),
    /** The messages of JavaScript errors. They can contain what the user typed or was shown. */
    val includeErrorMessages: Boolean = false,
)

/** Throw this from `TelemetryConfiguration.send` to drop a report instead of trying it again. */
class UndeliverableReportException(message: String) : Exception(message)

/** Collects and sends for one shell. Use it from one thread; [scope] must run there too. */
@InternalMnwuiApi
class Telemetry(
    private val configuration: TelemetryConfiguration,
    resource: Map<String, String>,
    private val scope: CoroutineScope,
    private val now: () -> Double,
    private val warn: (String) -> Unit,
) {
    private val resource = resource + configuration.attributes
    private val collector = TelemetryCollector(configuration.marks, configuration.includeErrorMessages, now())
    private val pending = ArrayDeque<TelemetryReport>()
    private var timer: Job? = null
    private var sending: Job? = null

    fun record(name: String, at: Double, fields: Map<String, Any?>) {
        collector.record(name, at, fields)
        if (timer != null || collector.isEmpty) return
        timer = scope.launch {
            delay(configuration.interval)
            timer = null
            flush()
        }
    }

    /** Sends everything collected so far. */
    fun flush() {
        timer?.cancel()
        timer = null
        collector.take(resource, now())?.let(pending::addLast)
        // Offline for long: the newest reports matter most.
        while (pending.size > MAX_PENDING) pending.removeFirst()
        if (sending?.isActive == true) return
        sending = scope.launch {
            while (true) {
                val report = pending.firstOrNull() ?: break
                try {
                    configuration.send(report)
                } catch (error: CancellationException) {
                    throw error
                } catch (error: UndeliverableReportException) {
                    warn("a telemetry report was dropped: ${error.message}")
                } catch (error: Exception) {
                    warn("telemetry could not be sent and will be tried again: $error")
                    break
                }
                pending.remove(report)
            }
        }
    }

    private companion object {
        const val MAX_PENDING = 10
    }
}
