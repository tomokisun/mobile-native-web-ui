import UserNotifications

final class ShellNotifications: NotificationsModule {
    func register(from screen: ScreenHandle) async throws -> PushRegistration {
        PushRegistration(service: .apns, token: try await PushNotifications.shared.register())
    }

    func setBadge(_ params: BadgeParams, from screen: ScreenHandle) async throws {
        guard params.count >= 0 else { throw BridgeError(code: "bad_params", message: "count: \(params.count)") }
        try await UNUserNotificationCenter.current().setBadgeCount(params.count)
    }

    func clear(from screen: ScreenHandle) {
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }
}
