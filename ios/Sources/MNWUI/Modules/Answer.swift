/// Answers the web once. When the dialog goes away unanswered, for example because the tab
/// changed under it, the last reference to this goes with it and the web gets `otherwise`.
final class Answer<Value> {
    private var continuation: CheckedContinuation<Value, Never>?
    private let otherwise: Value

    init(_ continuation: CheckedContinuation<Value, Never>, otherwise: Value) {
        self.continuation = continuation
        self.otherwise = otherwise
    }

    deinit { continuation?.resume(returning: otherwise) }

    func send(_ value: Value) {
        continuation?.resume(returning: value)
        continuation = nil
    }
}
