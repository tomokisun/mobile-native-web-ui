import ObjectiveC
import UIKit

/// Answers the web once. When the dialog goes away unanswered, for example because the tab
/// changed under it, the last reference to this goes with it and the web gets `otherwise`.
public final class Answer<Value> {
    private var continuation: CheckedContinuation<Value, Never>?
    private let otherwise: Value

    init(_ continuation: CheckedContinuation<Value, Never>, otherwise: Value) {
        self.continuation = continuation
        self.otherwise = otherwise
    }

    deinit { continuation?.resume(returning: otherwise) }

    /// Only the first call counts.
    public func send(_ value: Value) {
        continuation?.resume(returning: value)
        continuation = nil
    }
}

extension UIViewController {
    /// Pickers do not keep their delegate. Held here, it goes away with the picker and answers the web.
    @discardableResult
    func hold<Delegate: AnyObject>(_ delegate: Delegate) -> Delegate {
        objc_setAssociatedObject(self, Unmanaged.passUnretained(delegate).toOpaque(), delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return delegate
    }
}
