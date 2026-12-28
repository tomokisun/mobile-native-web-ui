import Foundation

/// Sends reports as OTLP/HTTP JSON, which OpenTelemetry Collectors and most monitoring services take.
/// Metrics go to `<endpoint>/v1/metrics` and errors, as log records, to `<endpoint>/v1/logs`.
public final class OtlpExporter: @unchecked Sendable {
    private static let delta = 1
    private static let severityError = 17

    private let endpoint: URL
    private let headers: [String: String]
    private let session: URLSession
    /// Its metrics arrived but its errors did not, so the next try must not count the metrics twice.
    private var halfSent: TelemetryReport?

    public convenience init(endpoint: URL, headers: [String: String] = [:]) {
        self.init(endpoint: endpoint, headers: headers, configuration: .ephemeral)
    }

    init(endpoint: URL, headers: [String: String], configuration: URLSessionConfiguration) {
        self.endpoint = endpoint
        self.headers = headers
        configuration.httpCookieStorage = nil
        configuration.timeoutIntervalForRequest = 10
        session = URLSession(configuration: configuration)
    }

    /// Handles one report at a time.
    public func send(_ report: TelemetryReport) async throws {
        if halfSent !== report { try await post("metrics", Self.metrics(report)) }
        if !report.errors.isEmpty {
            halfSent = report
            try await post("logs", Self.logs(report))
        }
        halfSent = nil
    }

    private func post(_ signal: String, _ body: [String: Any]) async throws {
        var request = URLRequest(url: endpoint.appending(path: "v1/\(signal)"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (_, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if 200..<300 ~= status { return }
        let message = "\(status) from \(request.url!.absoluteString)"
        if 400..<500 ~= status, status != 408, status != 429 { throw UndeliverableReport(message) }
        throw URLError(.badServerResponse, userInfo: [NSLocalizedDescriptionKey: message])
    }

    // MARK: Format

    static func metrics(_ report: TelemetryReport) -> [String: Any] {
        func point(_ attributes: [String: String], _ values: [String: Any]) -> [String: Any] {
            let common: [String: Any] = [
                "attributes": Self.attributes(attributes), "startTimeUnixNano": nanos(report.start), "timeUnixNano": nanos(report.end),
            ]
            return common.merging(values) { $1 }
        }
        let counts = Dictionary(grouping: report.counts, by: \.name).map { name, series -> [String: Any] in
            let points = series.map { point($0.attributes, ["asInt": "\($0.value)"]) }
            return ["name": name, "unit": "1", "sum": ["aggregationTemporality": delta, "isMonotonic": true, "dataPoints": points] as [String: Any]]
        }
        let timings = Dictionary(grouping: report.timings, by: \.name).map { name, series -> [String: Any] in
            let points = series.map {
                point($0.attributes, [
                    "count": "\($0.count)", "sum": $0.sum, "min": $0.min, "max": $0.max,
                    "explicitBounds": TelemetryReport.bounds, "bucketCounts": $0.buckets.map(String.init),
                ])
            }
            return ["name": name, "unit": "ms", "histogram": ["aggregationTemporality": delta, "dataPoints": points] as [String: Any]]
        }
        return envelope(report, "resourceMetrics", "scopeMetrics", "metrics", counts + timings)
    }

    static func logs(_ report: TelemetryReport) -> [String: Any] {
        envelope(report, "resourceLogs", "scopeLogs", "logRecords", report.errors.map {
            var values = ["exception.type": $0.type, "exception.stacktrace": $0.stack.joined(separator: "\n"), "count": "\($0.count)"]
            values["exception.message"] = $0.message
            values["route"] = $0.route
            return [
                "timeUnixNano": nanos($0.lastAt), "severityNumber": severityError, "severityText": "ERROR",
                "body": ["stringValue": $0.type], "attributes": attributes(values),
            ]
        })
    }

    private static func envelope(_ report: TelemetryReport, _ resources: String, _ scopes: String, _ items: String, _ values: [[String: Any]]) -> [String: Any] {
        let scope: [String: Any] = ["scope": ["name": "mnwui"], items: values]
        let resource: [String: Any] = ["resource": ["attributes": attributes(report.resource)], scopes: [scope]]
        return [resources: [resource]]
    }

    private static func attributes(_ values: [String: String]) -> [[String: Any]] {
        values.sorted { $0.key < $1.key }.map { ["key": $0.key, "value": ["stringValue": $0.value]] }
    }

    /// A double cannot hold today's date in nanoseconds.
    private static func nanos(_ ms: Double) -> String { "\(Int64(ms))000000" }
}
