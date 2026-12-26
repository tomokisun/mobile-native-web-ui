import Foundation

/// App-wide state and the query cache shared by all WebViews. The shell holds the truth.
@MainActor
public final class SharedStore {
    private static let maxQueries = 256

    private(set) var values: [String: Any] = [:]
    private var queries: [String: QueryEntry] = [:]
    /// Least recently used first.
    private var queryOrder: [String] = []
    /// Sends an event to every live screen except the one that caused it.
    var broadcast: (NativeEvent, ScreenHandle?) -> Void = { _, _ in }

    public subscript(key: String) -> Any? {
        get { values[key] }
        set { set(key, newValue, from: nil) }
    }

    func set(_ key: String, _ value: Any?, from screen: ScreenHandle?) {
        let stored = value is NSNull ? nil : value
        values[key] = stored
        broadcast(.storeChanged(StoreSetParams(key: key, value: stored ?? NSNull())), screen)
    }

    func query(_ hash: String) -> QueryEntry? {
        guard let entry = queries[hash] else { return nil }
        touch(hash)
        return entry
    }

    /// False when it already has newer data.
    @discardableResult
    func setQuery(_ entry: QueryEntry, from screen: ScreenHandle?) -> Bool {
        if let known = queries[entry.hash], known.updatedAt > entry.updatedAt { return false }
        queries[entry.hash] = entry
        touch(entry.hash)
        if queryOrder.count > Self.maxQueries { queries[queryOrder.removeFirst()] = nil }
        broadcast(.storeQueryChanged(QueryChangedPayload(hash: entry.hash, updatedAt: entry.updatedAt)), screen)
        return true
    }

    /// `keyPrefix` is a JSON array; it matches every key that starts with the same elements.
    nonisolated static func matches(_ hash: String, keyPrefix: String) -> Bool {
        let open = keyPrefix.dropLast()
        return open == "[" || hash == keyPrefix || hash.hasPrefix(open + ",")
    }

    func invalidateQueries(keyPrefix: String, from screen: ScreenHandle?) {
        for hash in queryOrder where Self.matches(hash, keyPrefix: keyPrefix) { queries[hash] = nil }
        queryOrder.removeAll { queries[$0] == nil }
        broadcast(.storeQueriesInvalidated(QueryInvalidateParams(keyPrefix: keyPrefix)), screen)
    }

    func clearQueries() {
        queries = [:]
        queryOrder = []
    }

    private func touch(_ hash: String) {
        if let index = queryOrder.lastIndex(of: hash) { queryOrder.remove(at: index) }
        queryOrder.append(hash)
    }
}
