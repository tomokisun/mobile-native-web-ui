import UIKit

/// Runs the Phase 0 scenarios (docs/phase0-poc-plan.md) without touch input,
/// so CI can measure on a simulator. Start with the launch argument `-mnwuiScenario all`,
/// or the environment variable `MNWUI_SCENARIO=all` (used by `xcrun devicectl` on devices).
@MainActor
final class ScenarioRunner {
    static var requested: String? {
        UserDefaults.standard.string(forKey: "mnwuiScenario") ?? ProcessInfo.processInfo.environment["MNWUI_SCENARIO"]
    }

    private let navigator: ShellNavigator
    private let iterations: Int

    init(navigator: ShellNavigator) {
        self.navigator = navigator
        let fromEnvironment = ProcessInfo.processInfo.environment["MNWUI_ITERATIONS"].flatMap(Int.init)
        iterations = max(1, UserDefaults.standard.integer(forKey: "mnwuiIterations").nonZero ?? fromEnvironment ?? 30)
    }

    func run() async {
        Metrics.shared.mark("scenario.start", ["iterations": iterations])
        await settle(1000)
        Metrics.shared.mark("phase", ["phase": "q2"]); await warmup()
        Metrics.shared.mark("phase", ["phase": "q3"]); await pushLatency()
        Metrics.shared.mark("phase", ["phase": "q4"]); await liveWindow()
        Metrics.shared.mark("phase", ["phase": "q1"]); await memory()
        Metrics.shared.mark("scenario.end")
        let csv = Metrics.shared.exportCSV(named: "metrics-latest.csv")
        Metrics.shared.writeDoneMarker(csv: csv)
    }

    /// Q2: time from WKWebView creation to runtime.ready, one at a time.
    private func warmup() async {
        for i in 0..<iterations {
            let pooled = PooledWebView(frame: navigator.pool.parking.bounds)
            navigator.pool.park(pooled)
            await pooled.waitUntilWarm()
            Metrics.shared.mark("q2.warm", ["i": i, "ms": Metrics.now() - pooled.createdAt])
            pooled.dispose()
        }
    }

    /// Q3: tap → push start, with and without a warm spare, for several API delays.
    private func pushLatency() async {
        for capacity in [1, 0] {
            navigator.pool.capacity = capacity
            for delay in [0, 100, 300] {
                for i in 0..<iterations {
                    await settle(capacity == 1 ? 400 : 50) // Give the pool time to replenish.
                    Metrics.shared.mark("q3.case", ["i": i, "capacity": capacity, "delay": delay])
                    await navigator.push(url: "/detail/\(i)?delay=\(delay)", tappedAt: Metrics.now())
                    await settle(600)
                    navigator.navigationController.popToRootViewController(animated: false)
                }
            }
        }
        navigator.pool.capacity = 1
    }

    /// Q4: push ten deep, then pop one by one and record restores of dormant screens.
    private func liveWindow() async {
        await settle(500)
        for depth in 1...10 {
            await navigator.push(url: "/detail/\(depth)?delay=0", tappedAt: Metrics.now())
            await settle(700)
        }
        for _ in 1...10 {
            navigator.navigationController.popViewController(animated: true)
            await settle(900)
        }
    }

    /// Q1: keep adding rendered WebViews; the CI host samples WebContent process memory meanwhile.
    private func memory() async {
        var held: [PooledWebView] = []
        for count in 1...16 {
            let pooled = PooledWebView(frame: navigator.pool.parking.bounds)
            navigator.pool.park(pooled)
            await pooled.waitUntilWarm()
            _ = try? await pooled.render(url: "/list?n=200")
            held.append(pooled)
            await settle(3000)
            Metrics.shared.mark("q1.sample", ["count": count, "terminated": held.filter { $0.state == .terminated }.count])
        }
        held.forEach { $0.dispose() }
    }

    private func settle(_ ms: Int) async {
        try? await Task.sleep(for: .milliseconds(ms))
    }
}

private extension Int {
    var nonZero: Int? { self == 0 ? nil : self }
}
