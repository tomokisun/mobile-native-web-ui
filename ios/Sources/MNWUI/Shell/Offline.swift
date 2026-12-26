import Foundation

/// The `OfflineStore` of this process, on a queue of its own that takes one task after the other.
@MainActor
final class Offline {
    /// Created and used on the queue only.
    private final class Files {
        lazy var store = OfflineStore(directory: .applicationSupportDirectory.appending(path: "mnwui-offline", directoryHint: .isDirectory))
    }

    private static let shared = Offline()

    /// Told when the waiting writes changed, or when a screen that was sending is gone.
    private let shells = NSHashTable<Shell>.weakObjects()
    private let queue = DispatchQueue(label: "dev.mnwui.offline", qos: .userInitiated)
    private let files = Files()
    private var sessions = 0

    static func open(user: String?, bundleVersion: String) -> Offline {
        shared.post { try $0.open(user: user, bundleVersion: bundleVersion) }
        return shared
    }

    func attach(_ shell: Shell) { shells.add(shell) }

    func use<T>(_ block: @escaping (OfflineStore) throws -> T) async throws -> T {
        try await withCheckedThrowingContinuation { continuation in
            queue.async { [files] in continuation.resume(with: Result { try block(files.store) }) }
        }
    }

    /// A full disk only costs the use without a connection.
    func post(_ block: @escaping (OfflineStore) throws -> Void) {
        queue.async { [files] in try? block(files.store) }
    }

    func query(_ hash: String) async -> QueryEntry? {
        let session = sessions
        let entry = try? await use { $0.queries.read(hash) }
        return session == sessions ? entry : nil
    }

    func writesChanged() {
        for shell in shells.allObjects { shell.broadcast(.outboxChanged, except: nil) }
    }

    func release(_ screen: String) {
        Task { if try await use({ $0.outbox.release(by: screen) }) { writesChanged() } }
    }

    /// Returns once nothing of another user is left, because the app may end right after a logout.
    func sessionChanged(user: String?) {
        sessions += 1
        queue.sync { try? files.store.sessionChanged(user: user) }
        writesChanged()
    }
}
