import CryptoKit
import Foundation

/// What the app keeps on the device for use without a connection: saved query data and writes that wait.
/// Everything in here belongs to one user. It reads and writes files, so use it from one background queue.
final class OfflineStore {
    let queries: SavedQueries
    let outbox: Outbox
    private let directory: URL
    private var bundleVersion = ""

    init(directory: URL) {
        self.directory = directory
        queries = SavedQueries(directory: directory.appending(path: "queries", directoryHint: .isDirectory))
        outbox = Outbox(directory: directory.appending(path: "outbox", directoryHint: .isDirectory))
    }

    /// Call before anything else. Drops everything of another user, and saved data that another version of
    /// the web bundle fetched, because it may have another shape.
    func open(user: String?, bundleVersion: String) throws {
        self.bundleVersion = bundleVersion
        let now = owner(user), before = savedOwner
        if before == now { return }
        queries.clear()
        if before?.first != now.first { outbox.clear() }
        try save(now)
    }

    /// After every login and logout. Writes only stay when `user` is known to be the one they belong to, as after
    /// a session that expired.
    func sessionChanged(user: String?) throws {
        let now = owner(user)
        queries.clear()
        if user == nil || savedOwner?.first != now.first { outbox.clear() }
        try save(now)
    }

    private var ownerFile: URL { directory.appending(path: "owner") }
    private var savedOwner: [String]? { (try? String(contentsOf: ownerFile, encoding: .utf8))?.components(separatedBy: "\n") }
    private func owner(_ user: String?) -> [String] { [user.map(sha256) ?? "", bundleVersion] }

    private func save(_ owner: [String]) throws {
        try replace(owner.joined(separator: "\n"), in: ownerFile)
        // It belongs to this device and may be old by the time a backup is restored.
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var folder = directory
        try folder.setResourceValues(values)
    }
}

/// Query data that outlives the app. One file per query: when it was fetched, its hash and its data, a line each.
final class SavedQueries {
    private static let maxFiles = 256
    private static let maxBytes = 20_000_000

    private let directory: URL
    init(directory: URL) { self.directory = directory }

    func read(_ hash: String) -> QueryEntry? {
        guard let saved = parts(of: file(for: hash)), saved.hash == hash else { return nil }
        return QueryEntry(hash: hash, data: saved.data, updatedAt: saved.updatedAt)
    }

    func write(_ entry: QueryEntry) throws {
        guard entry.data.utf8.count <= Self.maxBytes / 4 else { return }
        try replace("\(entry.updatedAt)\n\(entry.hash)\n\(entry.data)", in: file(for: entry.hash))
        let sizes = files.map { (file: $0, bytes: (try? $0.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) }
        var bytes = sizes.reduce(0) { $0 + $1.bytes }, count = sizes.count
        guard count > Self.maxFiles || bytes > Self.maxBytes else { return }
        // A little more than needed, so that this does not happen at every write.
        for item in sizes.map({ (file: $0.file, bytes: $0.bytes, updatedAt: parts(of: $0.file)?.updatedAt ?? 0) }).sorted(by: { $0.updatedAt < $1.updatedAt })
        where count > Self.maxFiles * 9 / 10 || bytes > Self.maxBytes * 9 / 10 {
            try? FileManager.default.removeItem(at: item.file)
            count -= 1
            bytes -= item.bytes
        }
    }

    /// Keeps the data for as long as nothing newer can be fetched.
    func invalidate(keyPrefix: String) {
        for file in files {
            guard let saved = parts(of: file), SharedStore.matches(saved.hash, keyPrefix: keyPrefix) else { continue }
            try? replace("0\n\(saved.hash)\n\(saved.data)", in: file)
        }
    }

    func clear() { try? FileManager.default.removeItem(at: directory) }

    private func file(for hash: String) -> URL { directory.appending(path: sha256(hash)) }

    private var files: [URL] {
        (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.fileSizeKey])) ?? []
    }

    private func parts(of file: URL) -> (updatedAt: Double, hash: String, data: String)? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        let lines = data.split(separator: UInt8(ascii: "\n"), maxSplits: 2, omittingEmptySubsequences: false)
        guard lines.count == 3, let updatedAt = Double(String(decoding: lines[0], as: UTF8.self)) else { return nil }
        return (updatedAt, String(decoding: lines[1], as: UTF8.self), String(decoding: lines[2], as: UTF8.self))
    }
}

/// Writes that wait for the server, oldest first, a file each. Only one screen at a time gets to send.
final class Outbox {
    /// Longer than a page waits for an answer, so that two never send the same write.
    private static let sendingTime = Duration.seconds(60)

    private struct Entry {
        let file: URL
        var write: PendingWrite
    }

    private let directory: URL
    private let now: () -> ContinuousClock.Instant
    private var entries: [Entry]
    private var sending: (id: String, by: String, until: ContinuousClock.Instant)?

    init(directory: URL, now: @escaping () -> ContinuousClock.Instant = { .now }) {
        self.directory = directory
        self.now = now
        let files = (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        entries = files.filter { Int($0.lastPathComponent) != nil }.sorted { $0.lastPathComponent < $1.lastPathComponent }.compactMap { file in
            guard let data = try? Data(contentsOf: file), let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let write = try? PendingWrite(json: json) else { return nil }
            return Entry(file: file, write: write)
        }
    }

    var writes: [PendingWrite] { entries.map(\.write) }

    func add(_ write: PendingWrite) throws {
        guard !entries.contains(where: { $0.write.id == write.id }) else { return }
        let last = entries.last.flatMap { Int($0.file.lastPathComponent) } ?? 0
        let entry = Entry(file: directory.appending(path: String(format: "%016ld", last + 1)), write: write)
        try save(entry)
        entries.append(entry)
    }

    func take(by screen: String) -> NextWrite {
        guard let next = entries.first(where: { $0.write.error == nil })?.write else { return NextWrite() }
        if let sending, sending.by != screen, now() < sending.until { return NextWrite(busy: true) }
        sending = (next.id, screen, now() + Self.sendingTime)
        return NextWrite(write: next)
    }

    func finish(_ result: WriteOutcomeParams, by screen: String) throws {
        let isSender = sending.map { $0.id == result.id && $0.by == screen } ?? false
        if isSender { sending = nil }
        switch result.outcome {
        // True even when it took so long that another screen is at it by now.
        case .sent: remove(result.id)
        case .refused: if isSender { try setError(result.error ?? "", of: result.id) }
        case .retry: break
        }
    }

    func retry(_ id: String) throws { try setError(nil, of: id) }

    func remove(_ id: String) {
        for entry in entries where entry.write.id == id { try? FileManager.default.removeItem(at: entry.file) }
        entries.removeAll { $0.write.id == id }
    }

    /// The screen is gone. True when it was sending.
    func release(by screen: String) -> Bool {
        guard sending?.by == screen else { return false }
        sending = nil
        return true
    }

    func clear() {
        try? FileManager.default.removeItem(at: directory)
        entries = []
        sending = nil
    }

    private func setError(_ error: String?, of id: String) throws {
        guard let index = entries.firstIndex(where: { $0.write.id == id }) else { return }
        var entry = entries[index]
        entry.write.error = error
        try save(entry)
        entries[index] = entry
    }

    private func save(_ entry: Entry) throws {
        try replace(String(decoding: JSONSerialization.data(withJSONObject: entry.write.json), as: UTF8.self), in: entry.file)
    }
}

private func sha256(_ text: String) -> String {
    SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
}

/// Either the old or the new text is there, also when the app ends in between.
private func replace(_ text: String, in file: URL) throws {
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data(text.utf8).write(to: file, options: .atomic)
}
