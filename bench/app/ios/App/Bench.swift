import MNWUI
import UIKit
import WebKit

/// One pass for bench/run.py. Uses only the SDK's public API, so the same harness measures any version of it.
/// `-mnwuiBench` takes `all` or a comma-separated list of sections, `-mnwuiBenchScale` multiplies their samples.
/// Writes Documents/bench.json: every metric maps to its raw samples.
@MainActor
final class Bench {
    private let window: UIWindow
    private var shell: Shell!
    private var onPush: (() -> Void)?
    private var events: [ShellMetric] = []
    private var samples: [String: [Double]] = [:]
    private let sections = Set((UserDefaults.standard.string(forKey: "mnwuiBench") ?? "all").split(separator: ",").map(String.init))
    private let scale = max(1, UserDefaults.standard.integer(forKey: "mnwuiBenchScale"))
    private let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    init(window: UIWindow) { self.window = window }

    func start() {
        let sceneAt = Self.now()
        var configuration = ShellConfiguration(webDirectory: Bundle.main.url(forResource: sections == ["demo"] ? "demo" : "dist", withExtension: nil)!)
        configuration.onMetric = { [weak self] in
            self?.events.append($0)
            if $0.name == "push" { self?.onPush?() }
        }
        shell = Shell(configuration: configuration)
        window.rootViewController = shell.rootViewController
        window.makeKeyAndVisible()
        shell.start(in: window)
        Task { await run(sceneAt: sceneAt) }
    }

    private func run(sceneAt: Double) async {
        let ready = await event("launch.firstReady", after: 0)
        if let started = Self.processStart() {
            add("launch.scene", sceneAt - started)
            if let warm = events.first(where: { $0.name == "webview.warm" }) { add("launch.warm", warm.at - started) }
            add("launch.firstReady", ready.at - started)
            add("launch.sdk", ready.at - sceneAt)
        }
        launchSteps(from: sceneAt, readyAt: ready.at)
        await waitForSpare()
        await settle(500)
        await checkpoint("idle")
        // Runs alone, with the demo's web bundle in place of the bench's own screens.
        if sections.contains("demo") { await demo() }
        // Runs alone too: looking at the pages costs time on the main thread.
        if sections.contains("probe") { for i in 0..<10 * scale { await probe(i) } }
        if runs("tab") { await tab() }
        if runs("push") { for i in 0..<10 * scale { await push(i) } }
        if runs("touch") { await touch() }
        if runs("list") { for _ in 0..<8 * scale { for name in ["list", "long", "rows"] { await list(name) } } }
        if runs("scroll") { for _ in 0..<2 * scale { await scroll() } }
        if runs("burst") { for _ in 0..<scale { for interval in [100, 300, 500] { await burst(6, interval: interval) } } }
        if runs("restore") { for _ in 0..<scale { await restore() } }
        if runs("store") { for _ in 0..<scale { await store() } }
        if runs("bridge") { for _ in 0..<5 * scale { await bridge() } }
        if runs("soak") {
            for _ in 0..<scale { await burst(50, interval: 60, record: false) }
            await waitForSpare()
            await settle(5000) // The pool gives up extra spares once it is quiet.
            await checkpoint("soaked")
        }
        write()
    }

    /// Where `launch.sdk` goes. Each step starts where the one before it ends.
    private func launchSteps(from start: Double, readyAt: Double) {
        func first(_ name: String) -> ShellMetric? { events.first { $0.name == name } }
        let page = first("bench.page")?.fields["data"] as? [String: Any]
        let render = first("screen.render")?.fields
        var from = start
        for (step, end) in [
            ("open", page?["opened"] as? Double),
            ("html", page?["html"] as? Double), ("parse", page?["parse"] as? Double), ("script", page?["script"] as? Double),
            ("evaluate", page?["evaluated"] as? Double), ("warm", first("webview.warm")?.at),
            ("request", render?["receivedAt"] as? Double), ("commit", render?["committedAt"] as? Double),
            ("paint", render?["readyAt"] as? Double), ("settle", readyAt),
        ] {
            guard let end else { continue }
            add("launch.step.\(step)", end - from)
            from = end
        }
    }

    // MARK: Sections

    /// Tap → push with a warm spare, frame pacing of the animation, and the time until the next spare is warm.
    private func push(_ i: Int) async {
        await waitForSpare()
        await settle(200)
        // Should stay 0: otherwise push.paintedRate cannot tell a blank WebView from a drawn one.
        for spare in webViews(in: window.subviews[0]) { add("warm.paintedRate", painted(spare) ? 1 : 0) }
        let tapped = Self.now(), before = events.count
        await open("/items/\(i)")
        let pushed = record(push: "push", since: tapped, after: before)
        renderSteps("push", after: before, taps: ["/items/\(i)": tapped])
        // What the user waits for: the page itself, seen on the screen that slides in.
        func isPainted() -> Bool { stack.topViewController.flatMap { webViews(in: $0.view).first }.map(painted) ?? false }
        add("push.paintedRate", isPainted() ? 1 : 0)
        while !isPainted(), Self.now() - tapped < 1000 { await settle(2) }
        add("push.tapToPainted", Self.now() - tapped)
        if let pushed { add("push.pushToPainted", Self.now() - pushed.at) }
        let frames = FrameMonitor()
        await settle(600)
        add("push.lateFrameMs", frames.stop())
        await waitForSpare()
        // No WebView got warm when the pool still had another spare.
        let warm = events[before...].first { $0.name == "webview.warm" }
        add("pool.refill", warm.map { $0.at - tapped } ?? 0)
        if let warm, warm.fields["reused"] as? Bool != true { add("warm.total", warm.fields["ms"] as? Double ?? -1) }
        stack.popToRootViewController(animated: false)
    }

    /// Whether the page is painted while it is still parked at the push, and when it is during the animation.
    private func probe(_ i: Int) async {
        await waitForSpare()
        await settle(300)
        var pushedAt = 0.0
        onPush = { [weak self] in
            guard let self else { return }
            onPush = nil
            let parked = webViews(in: window.subviews[0])
            add("probe.parkedCount", Double(parked.count))
            let from = Self.now()
            add("probe.parkedRate", parked.contains(where: painted) ? 1 : 0)
            pushedAt = Self.now()
            add("probe.lookMs", pushedAt - from)
        }
        await open("/items/\(i)")
        for step in 0..<12 {
            await settle(max(0, Int(pushedAt + Double(step) * 25 - Self.now())))
            let page = stack.topViewController.flatMap { webViews(in: $0.view).first }
            add("probe.at\(step * 25)Rate", page.map(painted) == true ? 1 : 0)
        }
        await settle(500)
        stack.popToRootViewController(animated: false)
    }

    /// The first visit to a tab, then going back and forth between two that are drawn.
    private func tab() async {
        await waitForSpare()
        for i in 0...20 {
            await settle(300)
            let tapped = Self.now(), name = i == 0 ? "tab.first" : "tab.switch"
            await open(i % 2 == 0 ? "/more" : "/")
            add("\(name).tapToShown", Self.now() - tapped)
            let tabs = shell.rootViewController as? UITabBarController ?? shell.rootViewController.children.lazy.compactMap { $0 as? UITabBarController }.first
            func isPainted() -> Bool { tabs?.selectedViewController.flatMap { webViews(in: $0.view).first }.map(painted) ?? false }
            while !isPainted(), Self.now() - tapped < 1000 { await settle(2) }
            add("\(name).tapToPainted", Self.now() - tapped)
        }
        await settle(500)
        await checkpoint("tabs")
        await open("/")
    }

    /// Taps on rows of a page. The first screens need 150 ms to fetch their data, the last ones have 200 rows to draw.
    private func touch() async {
        await waitForSpare()
        await open("/links")
        await settle(1000)
        for i in Array(0..<8) + Array(10..<18) {
            await waitForSpare()
            await settle(300)
            let before = events.count
            shell.store["touch"] = i
            _ = await event("push", after: before)
            record(push: i < 10 ? "touch" : "touchList", since: await event("touch.up", after: before).at, after: before)
            await settle(600)
            stack.popViewController(animated: false)
        }
        stack.popToRootViewController(animated: false)
    }

    /// 200 rows, 1,000 rows, and 1,000 of which only those in view are drawn.
    private func list(_ name: String) async {
        await waitForSpare()
        let before = events.count
        await open("/\(name)")
        let render = await event("screen.render", after: before)
        add("render.\(name)", render.fields["ms"] as? Double ?? -1)
        await settle(500)
        stack.popToRootViewController(animated: false)
    }

    /// Open, look for `interval` ms, go back, open the next: how often a spare was warm, and the wait it caused.
    private func burst(_ n: Int, interval: Int, record keeps: Bool = true) async {
        await waitForSpare()
        let first = events.count
        var taps: [String: Double] = [:]
        for i in 0..<n {
            let tapped = Self.now(), before = events.count
            taps["/items/\(i)"] = tapped
            await open("/items/\(i)")
            if keeps {
                let mark = record(push: "burst\(interval)", since: tapped, after: before)
                add("burst\(interval).hitRate", mark?.fields["spareHit"] as? Bool == true ? 1 : 0)
            }
            await settle(interval)
            stack.popToRootViewController(animated: false)
        }
        if keeps { renderSteps("burst\(interval)", after: first, taps: taps) }
    }

    /// Where the time from the tap to a drawn screen goes. Screens that closed before they were drawn are not in it.
    private func renderSteps(_ name: String, after first: Int, taps: [String: Double]) {
        for render in events[first...] where render.name == "screen.render" {
            guard let tapped = (render.fields["url"] as? String).flatMap({ taps[$0] }), let received = render.fields["receivedAt"] as? Double,
                  let committed = render.fields["committedAt"] as? Double, let ready = render.fields["readyAt"] as? Double else { continue }
            add("\(name).step.request", received - tapped)
            add("\(name).step.commit", committed - received)
            add("\(name).step.paint", ready - committed)
            add("\(name).step.settle", render.at - ready)
        }
    }

    /// The demo's real screens: each one pushed twice, two tabs for the first time, then four deep and back.
    private func demo() async {
        let screens = [("detail", "/items/3"), ("reviews", "/items/3/reviews"), ("kit", "/lab/kit"), ("form", "/lab/form"), ("text", "/lab/text")]
        for _ in 0..<2 * scale {
            for (name, url) in screens {
                await waitForSpare()
                await settle(300)
                let tapped = Self.now(), before = events.count
                await open(url)
                record(push: "demo.\(name)", since: tapped, after: before)
                func isPainted() -> Bool { stack.topViewController.flatMap { webViews(in: $0.view).first }.map(painted) ?? false }
                while !isPainted(), Self.now() - tapped < 1000 { await settle(2) }
                add("demo.\(name).tapToPainted", Self.now() - tapped)
                await settle(600)
                renderSteps("demo", after: before, taps: [url: tapped])
                stack.popToRootViewController(animated: false)
            }
        }
        for url in ["/lab", "/account"] {
            await waitForSpare()
            await settle(300)
            let tapped = Self.now()
            await open(url)
            add("demo.tab.tapToShown", Self.now() - tapped)
        }
        await open("/")
        for id in 1...2 {
            for url in ["/items/\(id)", "/items/\(id)/reviews"] {
                await waitForSpare()
                await open(url)
                await settle(700)
            }
        }
        await waitForSpare()
        await settle(500)
        await checkpoint("demo")
        for _ in 1...4 {
            let before = events.count
            stack.popViewController(animated: true)
            await settle(900)
            for mark in events[before...] where mark.name == "screen.restore" { add("demo.restore", mark.fields["ms"] as? Double ?? -1) }
        }
    }

    private func scroll() async {
        await waitForSpare()
        let before = events.count
        await open("/scroll")
        let done = await event("scroll.done", after: before).fields["data"] as? [String: Any]
        add("scroll.lateMs", done?["late"] as? Double ?? -1)
        add("scroll.worstMs", done?["worst"] as? Double ?? -1)
        stack.popToRootViewController(animated: false)
    }

    /// Four deep, then back: restores of screens that left the live window.
    private func restore() async {
        for depth in 1...4 {
            await waitForSpare()
            await open("/items/\(depth)")
            await settle(700)
        }
        await waitForSpare()
        await settle(500)
        await checkpoint("deep")
        for _ in 1...4 {
            let before = events.count, tapped = Self.now()
            let frames = FrameMonitor()
            stack.popViewController(animated: true)
            await settle(900)
            add("restore.lateFrameMs", frames.stop())
            for mark in events[before...] where mark.name == "screen.restore" {
                add("restore.total", mark.fields["ms"] as? Double ?? -1)
                add("restore.backToReady", mark.at - tapped)
            }
        }
    }

    /// The same push with little and with much shared state, which every new screen receives.
    private func store() async {
        for name in ["store.small", "store.large"] {
            shell.store["rows"] = name == "store.large" ? rows : nil
            for i in 0..<8 {
                await waitForSpare()
                await settle(400)
                let tapped = Self.now(), before = events.count
                await open("/items/\(i)")
                record(push: name, since: tapped, after: before)
                await settle(400)
                stack.popToRootViewController(animated: false)
            }
        }
        shell.store["rows"] = nil
    }

    private var rows: [[String: Any]] { (0..<1000).map { ["id": $0, "title": "アイテム \($0)", "price": $0 * 100] } }

    private func bridge() async {
        await waitForSpare()
        await open("/bridge")
        shell.store["small"] = 1
        shell.store["large"] = rows
        let before = events.count
        await settle(300)
        stack.popToRootViewController(animated: false)
        await open("/bridge")
        _ = await event("bridge.done", after: before)
        for mark in events[before...] where mark.name == "bridge.small" || mark.name == "bridge.large" {
            if let ms = (mark.fields["data"] as? [String: Any])?["ms"] as? Double { add(mark.name, ms) }
        }
        shell.store["small"] = nil
        shell.store["large"] = nil
        stack.popToRootViewController(animated: false)
    }

    // MARK: Helpers

    private var stack: UINavigationController {
        func find(_ controller: UIViewController) -> UINavigationController? {
            controller as? UINavigationController ?? controller.children.lazy.compactMap(find).first
        }
        return find(shell.rootViewController)!
    }

    private func open(_ url: String) async { _ = try? await shell.open(url, from: nil) }

    @discardableResult
    private func record(push name: String, since tapped: Double, after index: Int) -> ShellMetric? {
        guard let mark = events[index...].last(where: { $0.name == "push" }) else { return nil }
        add("\(name).tapToPush", mark.at - tapped)
        add("\(name).readyRate", mark.fields["via"] as? String == "ready" ? 1 : 0)
        return mark
    }

    private func event(_ name: String, after index: Int) async -> ShellMetric {
        while true {
            if let found = events[index...].first(where: { $0.name == name }) { return found }
            await settle(2)
        }
    }

    private func waitForSpare() async { while shell.status.warmSpareWebViews == 0 { await settle(2) } }

    private func runs(_ section: String) -> Bool { sections.contains("all") || sections.contains(section) }

    private func add(_ name: String, _ value: Double) { samples[name, default: []].append(value) }

    private func settle(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }

    private func webViews(in view: UIView) -> [WKWebView] {
        (view as? WKWebView).map { [$0] } ?? view.subviews.flatMap(webViews)
    }

    /// More colours than a blank page has. Small, because the look itself holds up what it measures.
    private func painted(_ view: UIView) -> Bool {
        let width = Int(view.bounds.width / 8), height = Int(view.bounds.height / 8)
        var pixels = [UInt32](repeating: 0, count: width * height)
        pixels.withUnsafeMutableBytes { bytes in
            guard let context = CGContext(
                data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { return }
            context.scaleBy(x: 0.125, y: 0.125)
            UIGraphicsPushContext(context)
            view.drawHierarchy(in: view.bounds, afterScreenUpdates: false)
            UIGraphicsPopContext()
        }
        return Set(pixels).count > 3
    }

    /// Lets the host measure WebKit process memory: it answers bench-mem-<name> with bench-mem-<name>.ok.
    private func checkpoint(_ name: String) async {
        let request = documents.appendingPathComponent("bench-mem-\(name)")
        try? FileManager.default.removeItem(atPath: request.path + ".ok")
        try? Data().write(to: request)
        for _ in 0..<100 where !FileManager.default.fileExists(atPath: request.path + ".ok") { await settle(100) }
    }

    private func write() {
        guard let data = try? JSONSerialization.data(withJSONObject: samples) else { return }
        try? data.write(to: documents.appendingPathComponent("bench.json"), options: .atomic)
    }

    private static func now() -> Double { Date().timeIntervalSince1970 * 1000 }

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
