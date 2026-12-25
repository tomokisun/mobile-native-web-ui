import UIKit

/// One benchmark pass for bench/run.py, started with `-mnwuiBench all`, or with a comma-separated
/// list of sections and `-mnwuiBenchScale n` to collect n times the samples of just those.
/// Writes Documents/bench.json: every metric maps to its raw samples.
@MainActor
final class BenchRunner {
    static var requested: Bool { UserDefaults.standard.string(forKey: "mnwuiBench") != nil }

    private let sections = Set((UserDefaults.standard.string(forKey: "mnwuiBench") ?? "").split(separator: ",").map(String.init))
    private let scale = max(1, UserDefaults.standard.integer(forKey: "mnwuiBenchScale"))

    private let navigator: ShellNavigator
    private let firstReadyAt: Double
    private var samples: [String: [Double]] = [:]
    private let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    init(navigator: ShellNavigator, firstReadyAt: Double) {
        self.navigator = navigator
        self.firstReadyAt = firstReadyAt
    }

    func run() async {
        if let started = Self.processStart() {
            add("launch.firstReady", firstReadyAt - started)
            for (metric, mark) in [("launch.main", "app.launch"), ("launch.webViewCreated", "webview.create"), ("launch.warm", "webview.warm")] {
                if let first = Metrics.shared.marks.first(where: { $0.name == mark }) { add(metric, first.at - started) }
            }
        }
        await waitForSpare()
        await settle(500)
        await checkpoint("idle")
        if runs("warm") { await warmup(8 * scale) }
        await waitForSpare()
        if runs("bridge") { await bridge(5 * scale) }
        if runs("push") { await push(10 * scale) }
        if runs("burst") {
            for _ in 0..<scale {
                for interval in [100, 300, 500] { await burst(6, interval: interval) }
            }
        }
        if runs("restore") {
            for _ in 0..<scale { await restore() }
        }
        write()
    }

    private func runs(_ section: String) -> Bool { sections.contains("all") || sections.contains(section) }

    /// Creation → runtime.ready of a WebView, split at the page's navigation start.
    private func warmup(_ n: Int) async {
        for _ in 0..<n {
            let pooled = PooledWebView(frame: navigator.pool.parking.bounds)
            navigator.pool.park(pooled)
            await pooled.waitUntilWarm()
            let warmAt = Metrics.now()
            add("warm.total", warmAt - pooled.createdAt)
            // Should stay 0: otherwise push.paintedRate cannot tell a blank WebView from a drawn one.
            add("warm.paintedRate", Self.paintedLayers(in: pooled) > 0 ? 1 : 0)
            if let page = pooled.pageStartedAt {
                add("warm.process", page - pooled.createdAt)
                add("warm.page", warmAt - page)
            }
            if let list = try? await pooled.render(url: "/list?n=200") {
                addRender("render.list", list)
            }
            pooled.dispose()
            await settle(100)
        }
    }

    private func bridge(_ rounds: Int) async {
        let (pooled, _) = await navigator.pool.take()
        navigator.pool.park(pooled)
        pooled.callHandler = navigator
        await waitForSpare()
        let small: [String: Any] = ["id": 1]
        let large: [String: Any] = ["rows": (0..<1000).map { ["id": $0, "title": "アイテム \($0)", "price": $0 * 100] as [String: Any] }]
        for _ in 0..<rounds {
            for (name, payload, n) in [("small", small, 40), ("large", large, 5)] {
                let started = Metrics.now()
                for _ in 0..<n { _ = try? await pooled.bridge.call("bench", "echo", payload) }
                add("bridge.nativeToWeb.\(name)", (Metrics.now() - started) / Double(n))
                if let result = try? await pooled.bridge.call("bench", "callNative", ["n": n, "payload": payload]), let ms = result["ms"] as? Double {
                    add("bridge.webToNative.\(name)", ms)
                }
            }
        }
        pooled.dispose()
    }

    /// Tap → push with a warm spare, frame pacing of the animation, and the time until the next spare is warm.
    private func push(_ n: Int) async {
        for i in 0..<n {
            await waitForSpare()
            await settle(200)
            let started = Metrics.now()
            async let refill: Void = waitForSpareAfterPush(started: started)
            await navigator.push(url: "/detail/\(i)?delay=0", tappedAt: started)
            let painted = Self.paintedLayers(in: (navigator.navigationController.topViewController as? ScreenViewController)?.live)
            add("push.paintedRate", painted > 0 ? 1 : 0)
            let frames = FrameMonitor()
            await settle(600)
            add("push.lateFrameMs", frames.stop())
            if let mark = Metrics.shared.marks.last(where: { $0.name == "push" }) {
                add("push.tapToPush", mark.fields["tapToPush"] as? Double ?? -1)
                add("push.readyRate", mark.fields["via"] as? String == "ready" ? 1 : 0)
            }
            await refill
            navigator.navigationController.popToRootViewController(animated: false)
        }
    }

    private func waitForSpareAfterPush(started: Double) async {
        // The spare is still counted until push() takes it, so wait for the take first.
        while navigator.pool.warmCount > 0, Metrics.now() - started < 50 { await Task.yield() }
        await waitForSpare()
        add("pool.refill", Metrics.now() - started)
    }

    /// Open, look for `interval` ms, go back, open the next: how often a spare was warm, and the wait it caused.
    private func burst(_ n: Int, interval: Int) async {
        await waitForSpare()
        for i in 0..<n {
            await navigator.push(url: "/detail/\(i)?delay=0", tappedAt: Metrics.now())
            if let mark = Metrics.shared.marks.last(where: { $0.name == "push" }) {
                add("burst\(interval).hitRate", mark.fields["spareHit"] as? Bool == true ? 1 : 0)
                add("burst\(interval).tapToPush", mark.fields["tapToPush"] as? Double ?? -1)
            }
            await settle(interval)
            navigator.navigationController.popToRootViewController(animated: false)
        }
    }

    /// Four deep, then back: restores of screens that left the live window.
    private func restore() async {
        for depth in 1...4 {
            await waitForSpare()
            await navigator.push(url: "/detail/\(depth)?delay=0", tappedAt: Metrics.now())
            await settle(700)
        }
        await waitForSpare()
        await settle(500)
        await checkpoint("deep")
        for _ in 1...4 {
            let before = Metrics.shared.marks.count
            navigator.navigationController.popViewController(animated: true)
            await settle(900)
            for mark in Metrics.shared.marks[before...] where mark.name == "screen.restore" {
                add("restore.total", mark.fields["ms"] as? Double ?? -1)
            }
        }
    }

    // MARK: Helpers

    /// Layers of the screen's WebView that already hold pixels. Zero means the push would start blank.
    private static func paintedLayers(in pooled: PooledWebView?) -> Int {
        func count(_ layer: CALayer) -> Int {
            (layer.contents == nil ? 0 : 1) + (layer.sublayers ?? []).reduce(0) { $0 + count($1) }
        }
        return (pooled?.webView).map { count($0.layer) } ?? 0
    }

    private func addRender(_ name: String, _ result: [String: Any]) {
        guard let received = result["receivedAt"] as? Double, let committed = result["committedAt"] as? Double,
              let ready = result["readyAt"] as? Double else { return }
        add("\(name).commit", committed - received)
        add("\(name).present", ready - committed)
    }

    private func add(_ name: String, _ value: Double) { samples[name, default: []].append(value) }

    private func waitForSpare() async {
        while navigator.pool.warmCount == 0 { try? await Task.sleep(for: .milliseconds(2)) }
    }

    private func settle(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }

    /// Lets the host measure WebKit process memory: it answers bench-mem-<name> with bench-mem-<name>.ok.
    private func checkpoint(_ name: String) async {
        add("memory.\(name).app", Metrics.footprintMB())
        let request = documents.appendingPathComponent("bench-mem-\(name)")
        try? Data().write(to: request)
        for _ in 0..<100 where !FileManager.default.fileExists(atPath: request.path + ".ok") { await settle(100) }
    }

    private func write() {
        guard let data = try? JSONSerialization.data(withJSONObject: samples) else { return }
        try? data.write(to: documents.appendingPathComponent("bench.json"), options: .atomic)
    }

    /// Wall-clock start of this process, so launch includes everything before main().
    private static func processStart() -> Double? {
        var info = kinfo_proc()
        var size = MemoryLayout<kinfo_proc>.stride
        var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
        guard sysctl(&mib, UInt32(mib.count), &info, &size, nil, 0) == 0 else { return nil }
        let start = info.kp_proc.p_un.__p_starttime
        return Double(start.tv_sec) * 1000 + Double(start.tv_usec) / 1000
    }
}

/// Sums how late display-link callbacks arrive while the app's main thread is animating.
@MainActor
private final class FrameMonitor: NSObject {
    private var link: CADisplayLink?
    private var last: CFTimeInterval?
    private var lateMs = 0.0

    override init() {
        super.init()
        link = CADisplayLink(target: self, selector: #selector(tick))
        link?.add(to: .main, forMode: .common)
    }

    @objc private func tick(_ link: CADisplayLink) {
        if let last {
            let extra = link.timestamp - last - link.duration
            if extra > link.duration / 2 { lateMs += extra * 1000 }
        }
        last = link.timestamp
    }

    func stop() -> Double {
        link?.invalidate()
        return lateMs
    }
}
