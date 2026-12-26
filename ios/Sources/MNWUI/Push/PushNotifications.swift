import UIKit
import UserNotifications

/// Connects APNs to the shell. The app delegate calls `install()` while it launches and passes
/// on the two answers to a registration, which UIKit gives to nobody else.
@MainActor
public final class PushNotifications: NSObject, UNUserNotificationCenterDelegate {
    public static let shared = PushNotifications()
    private static let registrationTimeout = Duration.seconds(30)

    private weak var shell: Shell?
    /// A tap that launched the app comes before there is a shell to open it.
    private var pendingOpen: NotificationPayload?
    private(set) var waiting: [UUID: CheckedContinuation<String, Error>] = [:]

    /// Call it before `application(_:didFinishLaunchingWithOptions:)` returns, or iOS drops the
    /// tap that launched the app. An app with its own notification delegate forwards to this one instead.
    public func install() {
        UNUserNotificationCenter.current().delegate = self
    }

    public func didRegister(deviceToken: Data) {
        finish(.success(deviceToken.map { String(format: "%02x", $0) }.joined()))
    }

    public func didFailToRegister(error: Error) {
        finish(.failure(BridgeError(code: "unavailable", message: error.localizedDescription)))
    }

    // MARK: Shell

    func attach(_ shell: Shell) {
        self.shell = shell
        guard let notification = pendingOpen else { return }
        pendingOpen = nil
        shell.open(notification)
    }

    func register() async throws -> String {
        let id = UUID()
        let timeout = Task { [weak self] in
            try await Task.sleep(for: Self.registrationTimeout)
            self?.waiting.removeValue(forKey: id)?.resume(throwing: BridgeError(
                code: "timeout", message: "APNs did not answer. Does the app delegate call PushNotifications.shared.didRegister(deviceToken:)?"
            ))
        }
        defer { timeout.cancel() }
        return try await withCheckedThrowingContinuation { continuation in
            waiting[id] = continuation
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    private func finish(_ result: Result<String, Error>) {
        let finished = waiting.values
        waiting = [:]
        finished.forEach { $0.resume(with: result) }
    }

    private func received(_ notification: NotificationPayload) -> UNNotificationPresentationOptions {
        shell?.visibleScreen?.deliver(.notificationsReceived(notification))
        return shell?.configuration.showsNotificationsInForeground == false ? [] : [.banner, .list, .sound, .badge]
    }

    private func opened(_ notification: NotificationPayload) {
        if let shell { shell.open(notification) } else { pendingOpen = notification }
    }

    // MARK: UNUserNotificationCenterDelegate

    public nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let payload = NotificationPayload(notification.request)
        DispatchQueue.main.async { completionHandler(self.received(payload)) }
    }

    public nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        // Buttons on a notification belong to the app.
        let payload = response.actionIdentifier == UNNotificationDefaultActionIdentifier ? NotificationPayload(response.notification.request) : nil
        DispatchQueue.main.async {
            if let payload { self.opened(payload) }
            completionHandler()
        }
    }
}

extension NotificationPayload {
    init(_ request: UNNotificationRequest) {
        let content = request.content
        // Keys are strings in anything that came as JSON.
        var data = content.userInfo as? [String: Any] ?? [:]
        data["aps"] = nil
        self.init(
            id: request.identifier, title: content.title.isEmpty ? nil : content.title, body: content.body.isEmpty ? nil : content.body,
            url: data["url"] as? String, data: JSONSerialization.isValidJSONObject(data) ? data : [:]
        )
    }
}
