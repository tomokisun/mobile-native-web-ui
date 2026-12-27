import MNWUI
import UIKit

/// Hands the web screens their access token. Replace the bodies with your own login.
final class Session: SessionProvider {
    private var token: String?

    func accessToken(forceRefresh: Bool) async throws -> AccessToken {
        AccessToken(token: token)
    }

    func login(from viewController: UIViewController) async throws -> Bool {
        token = "demo-token"
        return true
    }

    func logout() async throws {
        token = nil
    }
}
