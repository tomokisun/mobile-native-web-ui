package dev.mnwui.shell

import dev.mnwui.telemetry.Telemetry

/** One measurement. [at] is epoch milliseconds. Names and fields are listed in docs/public-api.md. */
class ShellMetric(val name: String, val at: Double, val fields: Map<String, Any?>)

/** The screen a measurement belongs to. */
internal interface MetricSource {
    val url: String

    /** The pattern of the route, which says nothing about the user. */
    val route: String
}

internal class Metrics(private val handler: ((ShellMetric) -> Unit)?) {
    var telemetry: Telemetry? = null
    var observer: ((ShellMetric) -> Unit)? = null

    fun mark(name: String, vararg fields: Pair<String, Any?>, source: MetricSource? = null, at: Double = now()) {
        if (handler == null && observer == null && telemetry == null) return
        val all = if (source == null) mapOf(*fields) else mapOf("url" to source.url, "route" to source.route, *fields)
        telemetry?.record(name, at, all)
        val metric = ShellMetric(name, at, all)
        handler?.invoke(metric)
        observer?.invoke(metric)
    }

    companion object {
        /** Epoch milliseconds, comparable with `performance.timeOrigin + performance.now()`. */
        fun now(): Double = System.currentTimeMillis().toDouble()
    }
}
