@testable import MNWUI
@testable import TestHost
import XCTest

private final class CollectorStub: URLProtocol {
    nonisolated(unsafe) static var logStatus = 200
    nonisolated(unsafe) static var requests: [String] = []

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let url = request.url!
        Self.requests.append("\(request.httpMethod!) \(url.path) \(request.value(forHTTPHeaderField: "api-key") ?? "")")
        let status = url.path.hasSuffix("logs") ? Self.logStatus : 200
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}

@MainActor
final class TelemetryTests: XCTestCase {
    private actor Inbox {
        var isOnline = false
        var isRefusing = false
        private(set) var tried = 0
        private(set) var reports: [TelemetryReport] = []

        func set(online: Bool, refusing: Bool = false) { (isOnline, isRefusing) = (online, refusing) }
        func receive(_ report: TelemetryReport) throws {
            tried += 1
            if isRefusing { throw UndeliverableReport("400") }
            guard isOnline else { throw URLError(.notConnectedToInternet) }
            reports.append(report)
        }
    }

    private func fixture() throws -> [String: Any] {
        let url = Bundle(for: Self.self).url(forResource: "telemetry", withExtension: "json")!
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    }

    private func report(includeErrorMessages: Bool = false) throws -> TelemetryReport {
        let fixture = try fixture()
        var collector = TelemetryCollector(
            marks: Set(fixture["marks"] as! [String]), includeErrorMessages: includeErrorMessages, start: fixture["start"] as! Double
        )
        for event in fixture["events"] as! [[String: Any]] {
            collector.record(event["name"] as! String, at: event["at"] as! Double, event["fields"] as! [String: Any])
        }
        let report = try XCTUnwrap(collector.take(resource: fixture["resource"] as! [String: String], now: fixture["end"] as! Double))
        XCTAssertNil(collector.take(resource: [:], now: 0))
        return report
    }

    /// Neither the order of metrics nor that of their points means anything.
    private func sorted(_ value: Any) -> Any {
        if let object = value as? [String: Any] { return object.mapValues(sorted) as NSDictionary }
        guard let array = value as? [Any] else { return value }
        guard array.first is [String: Any] else { return array as NSArray }
        let key = { (item: Any) in String(decoding: try! JSONSerialization.data(withJSONObject: item, options: .sortedKeys), as: UTF8.self) }
        return array.map(sorted).sorted { key($0) < key($1) } as NSArray
    }

    func testReportsMatchTheSharedFixture() throws {
        let (fixture, report) = (try fixture(), try report())
        XCTAssertEqual(sorted(OtlpExporter.metrics(report)) as? NSDictionary, sorted(fixture["metrics"]!) as? NSDictionary)
        XCTAssertEqual(sorted(OtlpExporter.logs(report)) as? NSDictionary, sorted(fixture["logs"]!) as? NSDictionary)
    }

    func testMessagesAreOptIn() throws {
        XCTAssertEqual(try report().errors.compactMap(\.message), [])
        XCTAssertEqual(Set(try report(includeErrorMessages: true).errors.compactMap(\.message)), [
            "bad: taro", "taro at x (https://evil.example/taro.js:1:1)\nis not a function", "taro",
        ])
    }

    func testReportsSurviveBeingOfflineAndARefusedOneIsDropped() async throws {
        let inbox = Inbox()
        let telemetry = Telemetry(
            configuration: TelemetryConfiguration(send: { try await inbox.receive($0) }, attributes: ["tier": "beta"], interval: .milliseconds(100)),
            bundleVersion: "1.2.3"
        )
        let warn = { telemetry.record("app.memoryWarning", at: Metrics.now(), [:]) }
        warn()
        warn()
        while await inbox.tried == 0 { try await Task.sleep(for: .milliseconds(20)) }
        await inbox.set(online: true)
        warn()
        await telemetry.flush().value
        let reports = await inbox.reports
        XCTAssertEqual(reports.map { $0.counts.map(\.value) }, [[2], [1]], "oldest first")
        XCTAssertEqual(reports.first?.resource["tier"], "beta")
        XCTAssertEqual(reports.first?.resource["mnwui.bundle.version"], "1.2.3")

        await inbox.set(online: true, refusing: true)
        warn()
        await telemetry.flush().value
        await inbox.set(online: true)
        warn()
        await telemetry.flush().value
        let count = await inbox.reports.count
        XCTAssertEqual(count, 3)
    }

    func testTheExporterPostsBothSignalsAndNeverRepeatsOne() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [CollectorStub.self]
        CollectorStub.requests = []
        let exporter = OtlpExporter(endpoint: URL(string: "https://collector.invalid/otlp")!, headers: ["api-key": "k"], configuration: configuration)
        let first = try report()
        CollectorStub.logStatus = 503
        do { try await exporter.send(first); XCTFail("no error") } catch { XCTAssertEqual((error as? URLError)?.code, .badServerResponse) }
        CollectorStub.logStatus = 200
        try await exporter.send(first)
        CollectorStub.logStatus = 401
        do { try await exporter.send(report()); XCTFail("no error") } catch { XCTAssertTrue(error is UndeliverableReport) }
        XCTAssertEqual(CollectorStub.requests, ["metrics", "logs", "logs", "metrics", "logs"].map { "POST /otlp/v1/\($0) k" })
    }

    func testTheShellReportsWhatHappens() async throws {
        let inbox = Inbox()
        await inbox.set(online: true)
        let shell = SceneDelegate.shared.startShell { $0.telemetry = TelemetryConfiguration { try await inbox.receive($0) } }
        func wait(_ what: String, _ condition: () -> Bool) async throws {
            for _ in 0..<1200 where !condition() { try await Task.sleep(for: .milliseconds(100)) }
            XCTAssertTrue(condition(), what)
        }
        try await wait("first screen") { shell.visibleScreen?.phase == .ready }
        shell.open(URL(string: "app:///items/secret-7")!)
        try await wait("item") { shell.visibleScreen?.handle.url == "/items/secret-7" && shell.visibleScreen?.phase == .ready }
        _ = try await shell.visibleScreen?.webView?.webView.evaluateJavaScript(
            "[...document.querySelectorAll('button')].find((b) => b.textContent === '例外').click()"
        )
        try await wait("error") { SceneDelegate.shared.metrics.contains { $0.name == "runtime.error" } }
        await shell.metrics.telemetry?.flush().value

        let reports = await inbox.reports
        let timings = reports.flatMap(\.timings)
        XCTAssertEqual(timings.first { $0.name == "mnwui.push.duration" }?.attributes["route"], "/items/:id")
        XCTAssertEqual(timings.first { $0.name == "mnwui.launch.duration" }?.attributes, ["ok": "true"])
        XCTAssertEqual(reports.flatMap(\.errors).map(\.type), ["RangeError"])
        XCTAssertEqual(reports.flatMap(\.errors).first?.route, "/items/:id")
        let frame = reports.flatMap(\.errors).first?.stack.first ?? ""
        XCTAssertTrue(frame.contains(#/\(assets/.+\.js:\d+:\d+\)/#), frame)
        let sent = try reports.map { try JSONSerialization.data(withJSONObject: [OtlpExporter.metrics($0), OtlpExporter.logs($0)]) }
        XCTAssertFalse(sent.contains { String(decoding: $0, as: UTF8.self).contains("secret") })
    }
}
