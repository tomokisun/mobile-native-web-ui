import Foundation
import os

/// One measurement. Names and fields are listed in docs/public-api.md.
public struct ShellMetric {
    public let name: String
    /// Epoch milliseconds.
    public let at: Double
    public let fields: [String: Any]
}

@MainActor
final class Metrics {
    var telemetry: Telemetry?
    private let handler: ((ShellMetric) -> Void)?
    var observer: ((ShellMetric) -> Void)?
    private let signposter = OSSignposter(subsystem: "dev.mnwui", category: "shell")

    init(handler: ((ShellMetric) -> Void)?) {
        self.handler = handler
    }

    /// Epoch milliseconds, comparable with `performance.timeOrigin + performance.now()`.
    nonisolated static func now() -> Double { Date().timeIntervalSince1970 * 1000 }

    /// - Parameter screen: Adds its `url` and `route`.
    func mark(_ name: String, _ fields: [String: Any] = [:], screen: ScreenHandle? = nil, at: Double = Metrics.now()) {
        signposter.emitEvent("mark", "\(name, privacy: .public)")
        guard handler != nil || observer != nil || telemetry != nil else { return }
        var fields = fields
        if let screen {
            fields["url"] = screen.url
            fields["route"] = screen.route
        }
        telemetry?.record(name, at: at, fields)
        let metric = ShellMetric(name: name, at: at, fields: fields)
        handler?(metric)
        observer?(metric)
    }
}
