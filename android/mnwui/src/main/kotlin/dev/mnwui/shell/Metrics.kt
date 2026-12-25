package dev.mnwui.shell

/** One measurement. [at] is epoch milliseconds. Names and fields are listed in docs/public-api.md. */
class ShellMetric(val name: String, val at: Double, val fields: Map<String, Any?>)

internal class Metrics(private val handler: ((ShellMetric) -> Unit)?) {
    fun mark(name: String, vararg fields: Pair<String, Any?>, at: Double = now()) {
        handler?.invoke(ShellMetric(name, at, mapOf(*fields)))
    }

    companion object {
        /** Epoch milliseconds, comparable with `performance.timeOrigin + performance.now()`. */
        fun now(): Double = System.currentTimeMillis().toDouble()
    }
}
