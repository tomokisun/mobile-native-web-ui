package com.example.mnwui.poc

import kotlinx.coroutines.delay
import java.io.File

/**
 * Runs the Phase 0 scenarios (docs/phase0-poc-plan.md) without touch input, so CI can measure on
 * an emulator. Start with `am start ... --es mnwuiScenario all --ei mnwuiIterations 30`.
 * Mirrors poc/ios ScenarioRunner so both platforms produce the same CSV marks.
 */
class ScenarioRunner(private val navigator: ShellNavigator, private val outDir: File, iterations: Int) {
    private val iterations = if (iterations > 0) iterations else 30

    suspend fun run() {
        Metrics.mark("scenario.start", "iterations" to iterations)
        delay(1000)
        Metrics.mark("phase", "phase" to "q2"); warmup()
        Metrics.mark("phase", "phase" to "q3"); pushLatency()
        Metrics.mark("phase", "phase" to "q4"); liveWindow()
        Metrics.mark("phase", "phase" to "q1"); memory()
        Metrics.mark("scenario.end")
        val csv = Metrics.exportCsv(outDir, "metrics-latest.csv")
        File(outDir, "scenario-done").writeText(csv.name)
    }

    /** Q2: time from WebView creation to runtime.ready, one at a time. */
    private suspend fun warmup() {
        repeat(iterations) { i ->
            val pooled = navigator.pool.makeDetached()
            pooled.waitUntilWarm()
            Metrics.mark("q2.warm", "i" to i, "ms" to Metrics.now() - pooled.createdAt)
            pooled.dispose()
        }
    }

    /** Q3: tap → push start, with and without a warm spare, for several API delays. */
    private suspend fun pushLatency() {
        for (capacity in listOf(1, 0)) {
            navigator.pool.capacity = capacity
            for (delayMs in listOf(0, 100, 300)) {
                repeat(iterations) { i ->
                    delay(if (capacity == 1) 400 else 50) // Give the pool time to replenish.
                    Metrics.mark("q3.case", "i" to i, "capacity" to capacity, "delay" to delayMs)
                    navigator.push("/detail/$i?delay=$delayMs", Metrics.now())
                    delay(600)
                    navigator.popToRoot()
                }
            }
        }
        navigator.pool.capacity = 1
    }

    /** Q4: push ten deep, then pop one by one and record restores of dormant screens. */
    private suspend fun liveWindow() {
        delay(500)
        for (depth in 1..10) {
            navigator.push("/detail/$depth?delay=0", Metrics.now())
            delay(700)
        }
        repeat(10) {
            navigator.pop(animated = true)
            delay(900)
        }
    }

    /** Q1: keep adding rendered WebViews; CI samples the renderer process memory meanwhile. */
    private suspend fun memory() {
        val held = mutableListOf<PooledWebView>()
        for (count in 1..16) {
            val pooled = navigator.pool.makeDetached()
            pooled.waitUntilWarm()
            runCatching { pooled.render("/list?n=200") }
            held += pooled
            delay(3000)
            Metrics.mark(
                "q1.sample",
                mapOf("count" to count, "terminated" to held.count { it.state == PooledWebView.State.TERMINATED }),
                withMemory = true,
            )
        }
        held.forEach { it.dispose() }
    }
}
