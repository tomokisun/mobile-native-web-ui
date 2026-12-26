import Network

/// Whether the device has a network at all. Whether a server answers only a request can tell.
@MainActor
final class Connectivity {
    /// True until the system says otherwise, which it does right after the start.
    private(set) var isOnline = true
    var onChange: (Bool) -> Void = { _ in }
    private let monitor = NWPathMonitor()

    init() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            MainActor.assumeIsolated { self?.set(online) }
        }
        monitor.start(queue: .main)
    }

    deinit { monitor.cancel() }

    private func set(_ online: Bool) {
        guard online != isOnline else { return }
        isOnline = online
        onChange(online)
    }
}
