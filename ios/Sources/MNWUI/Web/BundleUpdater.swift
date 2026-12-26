import CryptoKit
import Foundation

public enum UpdateResult: String, Sendable {
    /// Runs from the next cold start.
    case installed
    case upToDate
    /// Every newer release needs a newer shell or is still rolling out to other devices.
    case notEligible
    /// The newest release failed to start on this device before.
    case rejected
}

enum UpdateError: Error, Equatable {
    case badSignature
    case unsafePath(String)
    case missingEntry
    case mismatch(String)
    case http(Int)
    /// A download does not decompress to what the release says.
    case broken

    /// Why an update failed, without the addresses and paths in its message. Android uses the same words.
    static func reason(for error: Error) -> String {
        switch error {
        case UpdateError.http(let status): "http_\(status)"
        case UpdateError.badSignature, UpdateError.unsafePath: "untrusted"
        case is UpdateError, is BridgeError: "corrupt"
        case is URLError: "network"
        case let error as CocoaError where error.code == .propertyListReadCorrupt: "corrupt"
        default: "other"
        }
    }
}

/// Installs signed web bundles next to the one inside the app.
///
/// A bundle only changes at a cold start, so WebViews never mix versions. One that cannot draw its first screen in
/// `maxAttempts` launches is dropped for the one before it.
final class BundleUpdater: @unchecked Sendable {
    typealias Fetch = @Sendable (_ path: String) async throws -> Data

    static let feed = "release.json"
    static let maxAttempts = 2

    private struct Bundle: Codable, Equatable {
        let id: String
        let createdAt: Double
    }

    private struct State: Codable {
        var installId = UUID().uuidString
        var installed: Bundle?
        /// Launches of `installed` that have not drawn a screen yet. Nil once one did.
        var attempts: Int?
        /// What to return to while `installed` is unproven.
        var previous: Bundle?
        var pending: Bundle?
        var rejected: Set<String> = []
        /// `createdAt` of the newest release ever taken. It stays when that release is dropped, so older feeds bring
        /// nothing back.
        var newest: Double?
    }

    private let directory: URL
    private let key: P256.Signing.PublicKey
    private let shellVersion: String
    private let embedded: URL
    private let embeddedBuiltAt: Double
    private let fetch: Fetch
    private let lock = NSLock()
    /// Guarded by `lock`.
    private var state: State
    /// `state.attempts` as this launch counted it. Nil when the running bundle has proven itself.
    private var counted: Int?
    private var didRevert = false
    private var running: Task<UpdateResult, Error>?

    /// - Parameters:
    ///   - publicKey: Base64 of the DER key printed by `mnwui-release keygen`.
    ///   - embedded: The bundle inside the app.
    ///   - fetch: Fetches `release.json` or a path next to it.
    init(directory: URL, publicKey: String, shellVersion: String, embedded: URL, embeddedBuiltAt: Double, fetch: @escaping Fetch) throws {
        self.directory = directory
        key = try P256.Signing.PublicKey(derRepresentation: Data(base64Encoded: publicKey) ?? Data())
        self.shellVersion = shellVersion
        self.embedded = embedded
        self.embeddedBuiltAt = embeddedBuiltAt
        self.fetch = fetch
        state = (try? JSONDecoder().decode(State.self, from: Data(contentsOf: directory.appending(path: "state.json")))) ?? State()
    }

    /// Picks the bundle for this process. Nil means the one inside the app. Call once, before any WebView loads.
    func launch() -> URL? {
        lock.withLock {
            state.previous = usable(state.previous)
            if usable(state.installed) == nil {
                state.installed = state.previous
                state.previous = nil
                state.attempts = nil
            }
            if let pending = usable(state.pending) {
                if state.attempts == nil { state.previous = state.installed }
                state.installed = pending
                state.attempts = 0
            }
            state.pending = nil
            if let attempts = state.attempts, let installed = state.installed {
                if attempts >= Self.maxAttempts {
                    state.rejected.insert(installed.id)
                    state.installed = state.previous
                    state.previous = nil
                    state.attempts = nil
                    didRevert = true
                } else {
                    state.attempts = attempts + 1
                }
            }
            counted = state.attempts
            if state.installed != nil || isSaved { try? save() }
            return state.installed.map(folder)
        }
    }

    /// Whether `launch()` gave up on a bundle that could not draw its first screen. True once, however many shells ask.
    func takeReverted() -> Bool {
        lock.withLock {
            defer { didRevert = false }
            return didRevert
        }
    }

    /// While the first screen waits for its data the launch does not count: a user who gives up on a slow network
    /// says nothing about the bundle.
    func setWaiting(_ waiting: Bool) {
        lock.withLock {
            guard let counted else { return }
            state.attempts = waiting ? counted - 1 : counted
            try? save()
        }
    }

    /// The running bundle works.
    func confirm() {
        lock.withLock {
            counted = nil
            if state.attempts != nil {
                state.attempts = nil
                state.previous = nil
                try? save()
            }
            removeUnused()
        }
    }

    /// Downloads the newest release this device is eligible for. Calls that overlap share one download.
    func check() async throws -> UpdateResult {
        let task = lock.withLock {
            if let running { return running }
            let task = Task.detached(priority: .utility) { [self] in
                defer { lock.withLock { running = nil } }
                return try await runCheck()
            }
            running = task
            return task
        }
        return try await task.value
    }

    private func runCheck() async throws -> UpdateResult {
        // The install id decides the rollout share, so it has to outlive this process.
        try lock.withLock { if !isSaved { try save() } }
        let feed = try ReleaseFeed(json: Self.object(try await fetch(Self.feed)))
        let releases = try feed.releases.map(verified)
        let (known, newest) = lock.withLock {
            (max(embeddedBuiltAt, state.installed?.createdAt ?? 0, state.pending?.createdAt ?? 0), state.newest ?? 0)
        }
        let eligible = releases.first(where: isEligible)
        // What a release that is no longer the newest left behind.
        removeAll(in: "staging", except: eligible.map { [Self.id($0)] } ?? [])
        guard let release = eligible else { return releases.isEmpty ? .upToDate : .notEligible }
        guard release.createdAt > known, release.createdAt >= newest else { return releases.contains { $0.createdAt > max(known, newest) } ? .notEligible : .upToDate }
        return try await install(release)
    }

    private func verified(_ entry: SignedRelease) throws -> Release {
        // Signatures of other keys are for other versions of the app.
        guard let payload = Data(base64Encoded: entry.payload), entry.signatures.contains(where: { signature in
            guard let der = Data(base64Encoded: signature), let signature = try? P256.Signing.ECDSASignature(derRepresentation: der) else { return false }
            return key.isValidSignature(signature, for: payload)
        }) else { throw UpdateError.badSignature }
        return try Release(json: Self.object(payload))
    }

    private func isEligible(_ release: Release) -> Bool {
        guard release.version == 1, Self.compareVersions(shellVersion, release.minShellVersion) != .orderedAscending else { return false }
        // Stable per device and bundle, so raising the share only adds devices.
        let installId = lock.withLock { state.installId }
        let bucket = Double(UInt32(Self.sha256(Data("\(installId):\(Self.id(release))".utf8)).prefix(8), radix: 16)!) / 4_294_967_296
        return bucket < release.rollout
    }

    private func install(_ release: Release) async throws -> UpdateResult {
        let bundle = Bundle(id: Self.id(release), createdAt: release.createdAt)
        let known: UpdateResult? = try lock.withLock {
            if state.rejected.contains(bundle.id) { return .rejected }
            // The same files were signed again, for a wider rollout or to undo a release that has not run yet.
            if bundle.id == state.installed?.id {
                state.installed = bundle
                state.pending = nil
                try take(bundle)
                return .upToDate
            }
            if bundle.id == state.pending?.id {
                state.pending = bundle
                try take(bundle)
                return .installed
            }
            return nil
        }
        if let known { return known }
        if let file = release.files.first(where: { !Self.isSafe($0.path) }) { throw UpdateError.unsafePath(file.path) }
        guard Set(release.files.map(\.path)).isSuperset(of: ["index.html", "mnwui.json"]) else { throw UpdateError.missingEntry }

        let installed = lock.withLock { state.installed }
        let current = installed.map(folder) ?? embedded
        if installed == nil, release.files.allSatisfy({ Self.matches($0, Self.read(embedded, $0.path)) }) {
            try lock.withLock {
                state.pending = nil
                try take(bundle)
            }
            return .upToDate
        }

        // An interrupted download continues from the files already here.
        let staging = directory.appending(path: "staging/\(bundle.id)", directoryHint: .isDirectory)
        for file in release.files where !Self.matches(file, Self.read(staging, file.path)) {
            var data = Self.read(current, file.path)
            if !Self.matches(file, data) { data = await fromDelta(file, current) }
            if data == nil { data = try Delta.inflate(try await fetch("files/\(file.sha256)"), limit: file.size) }
            guard let data, Self.matches(file, data) else { throw UpdateError.mismatch(file.path) }
            let target = staging.appending(path: file.path)
            try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: target, options: .atomic)
        }
        try lock.withLock {
            let target = folder(bundle)
            try? FileManager.default.removeItem(at: target)
            try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: staging, to: target)
            state.pending = bundle
            try take(bundle)
        }
        return .installed
    }

    /// Nil when no delta starts from a file of the current bundle, or its result is not the file.
    private func fromDelta(_ file: ReleaseFile, _ current: URL) async -> Data? {
        for delta in file.deltas ?? [] {
            guard let base = Self.read(current, delta.path), Self.sha256(base).hasPrefix(delta.base) else { continue }
            // Whatever goes wrong here, the whole file still works.
            guard let download = try? await fetch("deltas/\(delta.base)-\(file.sha256)"),
                  let steps = try? Delta.inflate(download, limit: Delta.maxSize(file.size)),
                  let data = try? Delta.apply(steps, to: base, size: file.size), Self.matches(file, data) else { continue }
            return data
        }
        return nil
    }

    // MARK: Files. Callers hold the lock.

    private var isSaved: Bool { FileManager.default.fileExists(atPath: directory.appending(path: "state.json").path) }

    private func folder(_ bundle: Bundle) -> URL { directory.appending(path: "bundles/\(bundle.id)", directoryHint: .isDirectory) }

    private func usable(_ bundle: Bundle?) -> Bundle? {
        guard let bundle, bundle.createdAt > embeddedBuiltAt,
              FileManager.default.fileExists(atPath: folder(bundle).appending(path: "mnwui.json").path) else { return nil }
        return bundle
    }

    private func take(_ bundle: Bundle) throws {
        state.newest = max(state.newest ?? 0, bundle.createdAt)
        try save()
    }

    private func save() throws {
        if !FileManager.default.fileExists(atPath: directory.path) {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            var url = directory
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? url.setResourceValues(values)
        }
        try JSONEncoder().encode(state).write(to: directory.appending(path: "state.json"), options: .atomic)
    }

    private func removeUnused() {
        removeAll(in: "bundles", except: [state.installed, state.previous, state.pending].compactMap { $0?.id })
    }

    private func removeAll(in name: String, except kept: [String]) {
        let parent = directory.appending(path: name)
        for child in (try? FileManager.default.contentsOfDirectory(atPath: parent.path)) ?? [] where !kept.contains(child) {
            try? FileManager.default.removeItem(at: parent.appending(path: child))
        }
    }

    // MARK: Helpers

    static func compareVersions(_ a: String, _ b: String) -> ComparisonResult {
        let (x, y) = (a.split(separator: ".").map { Int($0) ?? 0 }, b.split(separator: ".").map { Int($0) ?? 0 })
        for index in 0..<max(x.count, y.count) {
            let (left, right) = (index < x.count ? x[index] : 0, index < y.count ? y[index] : 0)
            if left != right { return left < right ? .orderedAscending : .orderedDescending }
        }
        return .orderedSame
    }

    /// Rejects paths that would leave the bundle directory.
    static func isSafe(_ path: String) -> Bool {
        !path.contains("\\") && path.split(separator: "/", omittingEmptySubsequences: false).allSatisfy { !["", ".", ".."].contains($0) }
    }

    static func sha256(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    private static func id(_ release: Release) -> String {
        sha256(Data(release.files.sorted { $0.path < $1.path }.map { "\($0.path)\n\($0.sha256)\n" }.joined().utf8))
    }

    private static func read(_ directory: URL, _ path: String) -> Data? {
        try? Data(contentsOf: directory.appending(path: path))
    }

    private static func matches(_ file: ReleaseFile, _ data: Data?) -> Bool {
        guard let data else { return false }
        return data.count == file.size && sha256(data) == file.sha256
    }

    private static func object(_ data: Data) throws -> [String: Any] {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw BridgeError(code: "bad_release", message: "not an object")
        }
        return object
    }
}
