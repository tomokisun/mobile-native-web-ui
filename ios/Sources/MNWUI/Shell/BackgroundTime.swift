import UIKit

/// Keeps the app running after it has left the screen, until the work is done or iOS wants the time back.
@MainActor
func finishInBackground(_ name: String, _ work: @escaping @MainActor () async -> Void) {
    let time = BackgroundTime()
    time.id = UIApplication.shared.beginBackgroundTask(withName: name) { MainActor.assumeIsolated { time.end() } }
    Task {
        await work()
        time.end()
    }
}

@MainActor
private final class BackgroundTime {
    var id = UIBackgroundTaskIdentifier.invalid

    func end() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
