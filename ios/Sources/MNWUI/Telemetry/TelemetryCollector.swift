import Foundation

/// Adds up metric events. Only fields named here get into a report, so a new field of an event stays on the device
/// until someone decides otherwise. Android has the same rules; packages/bridge/fixtures/telemetry.json tests both.
struct TelemetryCollector {
    private struct Series: Hashable {
        let name: String
        let attributes: [String: String]
    }

    private struct ErrorKey: Hashable {
        let type: String
        let route: String?
        let stack: [String]
    }

    private struct Values {
        var buckets = [Int](repeating: 0, count: TelemetryReport.bounds.count + 1)
        var sum = 0.0
        var min = Double.infinity
        var max = 0.0
    }

    private struct Seen {
        let message: String?
        var count = 0
        var lastAt = 0.0
    }

    private static let maxErrors = 50
    private static let maxFrames = 20
    private static let maxMessage = 500

    private let marks: Set<String>
    private let includeErrorMessages: Bool
    private var start: Double
    private var counts: [Series: Int] = [:]
    private var timings: [Series: Values] = [:]
    private var errors: [ErrorKey: Seen] = [:]

    /// - Parameter start: When the first report starts, in epoch milliseconds.
    init(marks: Set<String>, includeErrorMessages: Bool, start: Double) {
        self.marks = marks
        self.includeErrorMessages = includeErrorMessages
        self.start = start
    }

    var isEmpty: Bool { counts.isEmpty && timings.isEmpty }

    mutating func record(_ name: String, at: Double, _ fields: [String: Any]) {
        let route = fields["route"] as? String
        if let data = fields["data"] {
            // The name and the data come from the app's own `mark()`.
            guard marks.contains(name) else { return }
            if let ms = (data as? [String: Any])?["ms"] as? Double {
                time("mnwui.mark.duration", ms, ["mark": name])
            } else {
                count("mnwui.mark", ["mark": name])
            }
            return
        }
        switch name {
        case "launch.firstReady":
            time("mnwui.launch.duration", fields["ms"], ["ok": fields["ok"]])
        case "push":
            let sinceTap = (fields["tapToPush"] as? Double).flatMap { $0 >= 0 ? $0 : nil }
            time("mnwui.push.duration", sinceTap.map { $0 as Any } ?? fields["nativeToPush"], [
                "route": route, "presentation": fields["presentation"], "via": fields["via"], "spare_hit": fields["spareHit"],
                "start": sinceTap == nil ? "app" : "tap",
            ])
        case "screen.render", "screen.restore":
            time("mnwui.screen.render.duration", fields["ms"], [
                "route": route, "spare_hit": fields["hit"], "restored": name == "screen.restore",
            ])
        case "screen.recover":
            count("mnwui.screen.recovered", ["route": route, "visible": fields["visible"]])
        case "screen.failed":
            count("mnwui.screen.failed", ["route": route, "reason": fields["reason"]])
            if fields["error"] != nil { error(at, route, fields) }
        case "webview.terminated":
            count("mnwui.webview.terminated")
        case "webview.loadFailed":
            count("mnwui.webview.load_failed")
        case "app.memoryWarning":
            count("mnwui.memory_warning")
        case "update":
            count("mnwui.update.check", ["result": fields["result"] ?? "error", "reason": fields["reason"]])
        case "update.reverted":
            count("mnwui.update.reverted")
        case "runtime.error":
            error(at, route, fields)
        default:
            break
        }
    }

    /// Returns what was added up since the last call, or nil when there is nothing.
    mutating func take(resource: [String: String], now: Double) -> TelemetryReport? {
        guard !isEmpty else { return nil }
        let report = TelemetryReport(
            // The clock can be set back.
            resource: resource, start: Swift.min(start, now), end: now,
            counts: counts.map { .init(name: $0.name, attributes: $0.attributes, value: $1) },
            timings: timings.map {
                .init(name: $0.name, attributes: $0.attributes, count: $1.buckets.reduce(0, +), sum: $1.sum, min: $1.min, max: $1.max, buckets: $1.buckets)
            },
            errors: errors.map { .init(type: $0.type, route: $0.route, stack: $0.stack, message: $1.message, count: $1.count, lastAt: $1.lastAt) }
        )
        self = TelemetryCollector(marks: marks, includeErrorMessages: includeErrorMessages, start: now)
        return report
    }

    private mutating func count(_ name: String, _ attributes: [String: Any?] = [:]) {
        counts[Self.series(name, attributes), default: 0] += 1
    }

    private mutating func time(_ name: String, _ value: Any?, _ attributes: [String: Any?]) {
        guard let ms = value as? Double, ms.isFinite, ms >= 0 else { return }
        var values = timings[Self.series(name, attributes)] ?? Values()
        values.buckets[TelemetryReport.bounds.firstIndex { ms <= $0 } ?? TelemetryReport.bounds.count] += 1
        values.sum += ms
        values.min = Swift.min(values.min, ms)
        values.max = Swift.max(values.max, ms)
        timings[Self.series(name, attributes)] = values
    }

    private mutating func error(_ at: Double, _ route: String?, _ fields: [String: Any]) {
        let type = (fields["error"] as? String).flatMap { Self.matches(Self.typePattern, $0) ? $0 : nil } ?? "Error"
        count("mnwui.runtime.error", ["route": route, "type": type])
        let message = fields["message"] as? String ?? ""
        let key = ErrorKey(type: type, route: route, stack: Self.frames(fields["stack"] as? String ?? "", message: message))
        if errors[key] == nil, errors.count == Self.maxErrors { return }
        var seen = errors[key] ?? Seen(message: includeErrorMessages ? String(message.prefix(Self.maxMessage)) : nil)
        seen.count += 1
        seen.lastAt = at
        errors[key] = seen
    }

    private static func series(_ name: String, _ attributes: [String: Any?]) -> Series {
        Series(name: name, attributes: attributes.compactMapValues { value in
            if let text = value as? String { return text }
            return (value as? Bool).map { $0 ? "true" : "false" }
        })
    }

    // MARK: Stacks

    private static let typePattern = try! NSRegularExpression(pattern: #"^[A-Za-z_$][\w$]{0,63}$"#)
    private static let functionPattern = try! NSRegularExpression(pattern: #"^[\w$.<>\[\] /*\-]{1,100}$"#)
    /// Chromium writes `at load (https://host/assets/a.js:1:2)`, WebKit `load@mnwui://app/assets/a.js:1:2`.
    private static let framePattern = try! NSRegularExpression(
        pattern: #"^(?:at (?:async )?(?:(.+?) \()?|(.*?)@)(?:https?|mnwui)://[^/\s]+/([^\s?#:]+\.(?:js|mjs|jsx|ts|tsx|html))(?:[?#][^\s:]*)?:(\d+):(\d+)\)?$"#
    )

    private static func matches(_ pattern: NSRegularExpression, _ text: String) -> Bool {
        pattern.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
    }

    /// Keeps where the code was and drops the rest. Chromium starts a stack with the message.
    private static func frames(_ stack: String, message: String) -> [String] {
        var stack = stack
        if !message.isEmpty, let range = stack.range(of: message) { stack.removeSubrange(range) }
        let frames = stack.components(separatedBy: "\n").lazy.compactMap { line -> String? in
            let line = line.trimmingCharacters(in: .whitespaces)
            guard let match = framePattern.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)) else { return nil }
            let part = { (index: Int) in Range(match.range(at: index), in: line).map { String(line[$0]) } }
            let name = part(1) ?? part(2) ?? ""
            return "\(matches(functionPattern, name) ? name : "?") (\(part(3)!):\(part(4)!):\(part(5)!))"
        }
        return Array(frames.prefix(maxFrames))
    }
}
