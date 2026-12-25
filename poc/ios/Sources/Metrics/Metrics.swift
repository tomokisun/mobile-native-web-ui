import Foundation
import os

/// Records measurement marks for docs/phase0-poc-plan.md.
/// Every mark goes to os_signpost (Instruments) and to an in-memory log exported as CSV.
@MainActor
final class Metrics {
    static let shared = Metrics()

    struct Mark {
        let at: Double
        let name: String
        let fields: [String: Any]
    }

    private let signposter = OSSignposter(subsystem: "com.example.mnwui.poc", category: .pointsOfInterest)
    private let logger = Logger(subsystem: "com.example.mnwui.poc", category: "metrics")
    private(set) var marks: [Mark] = []

    /// Epoch milliseconds, comparable with `performance.timeOrigin + performance.now()` in the web runtime.
    nonisolated static func now() -> Double { Date().timeIntervalSince1970 * 1000 }

    func mark(_ name: String, _ fields: [String: Any] = [:]) {
        var fields = fields
        fields["footprintMB"] = Self.footprintMB()
        marks.append(Mark(at: Self.now(), name: name, fields: fields))
        signposter.emitEvent("mark", "\(name, privacy: .public)")
        logger.debug("\(name, privacy: .public) \(String(describing: fields), privacy: .public)")
    }

    /// Writes all marks to Documents/metrics-<device>-<date>.csv (visible in the Files app).
    func exportCSV(named fixedName: String? = nil) -> URL? {
        let keys = Array(Set(marks.flatMap { $0.fields.keys })).sorted()
        var lines = [(["at", "name"] + keys).joined(separator: ",")]
        for mark in marks {
            let values = keys.map { key in mark.fields[key].map { csvEscape(String(describing: $0)) } ?? "" }
            lines.append(([String(format: "%.3f", mark.at), mark.name] + values).joined(separator: ","))
        }
        let stamp = ISO8601DateFormatter().string(from: Date()).replacingOccurrences(of: ":", with: "-")
        let name = fixedName ?? "metrics-\(Self.deviceModel())-\(stamp).csv"
        guard let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return nil }
        let url = dir.appendingPathComponent(name)
        do {
            try lines.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8)
            return url
        } catch {
            logger.error("export failed: \(error.localizedDescription, privacy: .public)")
            return nil
        }
    }

    /// Tells CI the scenario finished: Documents/scenario-done contains the CSV file name.
    func writeDoneMarker(csv: URL?) {
        guard let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        try? (csv?.lastPathComponent ?? "export-failed").write(to: dir.appendingPathComponent("scenario-done"), atomically: true, encoding: .utf8)
    }

    /// This app's phys_footprint in MB. WebContent processes are separate and need Instruments.
    nonisolated static func footprintMB() -> Double {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let result = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        guard result == KERN_SUCCESS else { return -1 }
        return (Double(info.phys_footprint) / 1_048_576 * 10).rounded() / 10
    }

    nonisolated static func deviceModel() -> String {
        var system = utsname()
        uname(&system)
        return withUnsafeBytes(of: &system.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
    }

    private func csvEscape(_ value: String) -> String {
        value.contains(",") || value.contains("\"") ? "\"\(value.replacingOccurrences(of: "\"", with: "\"\""))\"" : value
    }
}
