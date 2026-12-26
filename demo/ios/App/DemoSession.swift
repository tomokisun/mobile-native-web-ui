import MNWUI
import UIKit

/// A pretend login: enough to show where an app plugs in its own.
final class DemoSession: SessionProvider {
    static let shared = DemoSession()
    static let key = "demo.loggedIn"

    func accessToken(forceRefresh: Bool) async throws -> AccessToken {
        guard UserDefaults.standard.bool(forKey: Self.key) else { return AccessToken() }
        return AccessToken(token: "demo-token", expiresAt: (Date().timeIntervalSince1970 + 600) * 1000)
    }

    func login(from viewController: UIViewController) async throws -> Bool {
        UserDefaults.standard.set(true, forKey: Self.key)
        return true
    }

    func logout() async throws {
        UserDefaults.standard.removeObject(forKey: Self.key)
    }
}

/// Puts the app back to its first launch, for UI tests.
enum DemoReset {
    static func run() {
        UserDefaults.standard.removeObject(forKey: DemoSession.key)
        // Where the shell keeps downloaded web bundles.
        try? FileManager.default.removeItem(at: .applicationSupportDirectory.appending(path: "mnwui"))
        SecItemDelete([kSecClass: kSecClassGenericPassword] as CFDictionary)
    }
}
