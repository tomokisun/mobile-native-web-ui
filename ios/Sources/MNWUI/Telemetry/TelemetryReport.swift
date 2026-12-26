import Foundation

/// What happened in one stretch of time, added up. It holds route patterns instead of URLs, and nothing that tells users apart.
public final class TelemetryReport: Sendable {
    public struct Count: Sendable {
        public let name: String
        public let attributes: [String: String]
        public let value: Int
    }

    /// Milliseconds as a histogram, so percentiles can be taken over many devices.
    public struct Timing: Sendable {
        public let name: String
        public let attributes: [String: String]
        public let count: Int
        public let sum: Double
        public let min: Double
        public let max: Double
        /// `buckets[i]` counts the values up to `bounds[i]`; the last one counts the rest.
        public let buckets: [Int]
    }

    public struct ScriptError: Sendable {
        /// Such as `TypeError`.
        public let type: String
        public let route: String?
        /// Innermost first: `load (assets/items-3f2a.js:1:234)`.
        public let stack: [String]
        /// Nil unless `includeErrorMessages` is on.
        public let message: String?
        public let count: Int
        public let lastAt: Double
    }

    public static let bounds: [Double] = [10, 20, 35, 50, 75, 100, 150, 200, 300, 500, 750, 1_000, 2_000, 5_000, 10_000]

    /// About the app and the device, by OpenTelemetry name: `service.version`, `os.version`, `mnwui.bundle.version`.
    public let resource: [String: String]
    /// Epoch milliseconds.
    public let start: Double
    public let end: Double
    public let counts: [Count]
    public let timings: [Timing]
    public let errors: [ScriptError]

    init(resource: [String: String], start: Double, end: Double, counts: [Count], timings: [Timing], errors: [ScriptError]) {
        self.resource = resource
        self.start = start
        self.end = end
        self.counts = counts
        self.timings = timings
        self.errors = errors
    }
}
