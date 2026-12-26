import os
import UIKit

/// Adds up what happens in the app and hands it to `send`. Without it nothing leaves the device.
public struct TelemetryConfiguration {
    /// Delivers a report, for example `OtlpExporter(endpoint: url).send`. When it throws, the report is tried again later.
    public var send: @Sendable (TelemetryReport) async throws -> Void
    /// Added to every report, for example `deployment.environment.name`. Do not put anything about the user here.
    public var attributes: [String: String]
    /// Reports go out this often while something happens, and when the app leaves the screen.
    public var interval: Duration
    /// Names of the app's own `mark()` events to include. Of their data only a numeric `ms` is used.
    public var marks: Set<String>
    /// The messages of JavaScript errors. They can contain what the user typed or was shown.
    public var includeErrorMessages: Bool

    public init(
        send: @escaping @Sendable (TelemetryReport) async throws -> Void, attributes: [String: String] = [:], interval: Duration = .seconds(60),
        marks: Set<String> = [], includeErrorMessages: Bool = false
    ) {
        self.send = send
        self.attributes = attributes
        self.interval = interval
        self.marks = marks
        self.includeErrorMessages = includeErrorMessages
    }
}

/// Throw this from `TelemetryConfiguration.send` to drop a report instead of trying it again.
public struct UndeliverableReport: Error {
    public let message: String

    public init(_ message: String) {
        self.message = message
    }
}

/// Collects and sends for one shell.
@MainActor
final class Telemetry {
    private static let maxPending = 10

    private let configuration: TelemetryConfiguration
    private let resource: [String: String]
    private let logger = Logger(subsystem: "dev.mnwui", category: "telemetry")
    private var collector: TelemetryCollector
    private var pending: [TelemetryReport] = []
    private var timer: Task<Void, Never>?
    private var sending: Task<Void, Never>?
    private var backgroundTask = UIBackgroundTaskIdentifier.invalid

    init(configuration: TelemetryConfiguration, bundleVersion: String) {
        self.configuration = configuration
        let app = Bundle.main
        resource = [
            "service.name": app.bundleIdentifier ?? "app",
            "service.version": app.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0",
            "os.name": UIDevice.current.systemName,
            "os.version": UIDevice.current.systemVersion,
            "mnwui.bundle.version": bundleVersion,
            "mnwui.shell.version": Shell.version,
        ].merging(configuration.attributes) { $1 }
        collector = TelemetryCollector(marks: configuration.marks, includeErrorMessages: configuration.includeErrorMessages, start: Metrics.now())
    }

    func record(_ name: String, at: Double, _ fields: [String: Any]) {
        collector.record(name, at: at, fields)
        guard timer == nil, !collector.isEmpty else { return }
        timer = Task { [weak self, interval = configuration.interval] in
            try? await Task.sleep(for: interval)
            if !Task.isCancelled { self?.flush() }
        }
    }

    /// Sends everything collected so far. The task ends once it was tried.
    @discardableResult
    func flush() -> Task<Void, Never> {
        timer?.cancel()
        timer = nil
        if let report = collector.take(resource: resource, now: Metrics.now()) { pending.append(report) }
        // Offline for long: the newest reports matter most.
        if pending.count > Self.maxPending { pending.removeFirst(pending.count - Self.maxPending) }
        if let sending { return sending }
        let task = Task { await sendPending() }
        sending = task
        return task
    }

    /// Asks iOS for the time it takes to send.
    func flushInBackground() {
        endBackgroundTask()
        backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "dev.mnwui.telemetry") { [weak self] in
            MainActor.assumeIsolated { self?.endBackgroundTask() }
        }
        Task {
            await flush().value
            endBackgroundTask()
        }
    }

    private func endBackgroundTask() {
        guard backgroundTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(backgroundTask)
        backgroundTask = .invalid
    }

    private func sendPending() async {
        defer { sending = nil }
        while let report = pending.first {
            do {
                try await configuration.send(report)
            } catch let error as UndeliverableReport {
                logger.warning("a telemetry report was dropped: \(error.message, privacy: .public)")
            } catch {
                logger.warning("telemetry could not be sent and will be tried again: \(error, privacy: .public)")
                return
            }
            pending.removeAll { $0 === report }
        }
    }
}
