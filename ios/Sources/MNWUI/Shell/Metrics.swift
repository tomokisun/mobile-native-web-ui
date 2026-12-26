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
    private let handler: ((ShellMetric) -> Void)?
    var observer: ((ShellMetric) -> Void)?
    private let signposter = OSSignposter(subsystem: "dev.mnwui", category: "shell")

    init(handler: ((ShellMetric) -> Void)?) {
        self.handler = handler
    }

    /// Epoch milliseconds, comparable with `performance.timeOrigin + performance.now()`.
    nonisolated static func now() -> Double { Date().timeIntervalSince1970 * 1000 }

    func mark(_ name: String, _ fields: [String: Any] = [:], at: Double = Metrics.now()) {
        signposter.emitEvent("mark", "\(name, privacy: .public)")
        guard handler != nil || observer != nil else { return }
        let metric = ShellMetric(name: name, at: at, fields: fields)
        handler?(metric)
        observer?(metric)
    }
}
