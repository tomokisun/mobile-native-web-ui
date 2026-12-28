import MNWUI
import Security
import UIKit

/// Hands the web screens their access token. Replace the body of `login` and the ID with your own.
final class Session: SessionProvider {
    private var token = Keychain.read() {
        didSet { Keychain.write(token) }
    }

    /// Decides whose waiting writes these are, so it must differ for every user.
    var userID: String? { token == nil ? nil : "demo-user" }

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

/// Keeps the token across launches.
enum Keychain {
    private static var item: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.example.starter.session", kSecAttrAccount: "token"]
    }

    static func read() -> String? {
        var data: CFTypeRef?
        SecItemCopyMatching(item.merging([kSecReturnData: true]) { $1 } as CFDictionary, &data)
        return (data as? Data).map { String(decoding: $0, as: UTF8.self) }
    }

    static func write(_ token: String?) {
        SecItemDelete(item as CFDictionary)
        guard let token else { return }
        let attributes: [CFString: Any] = [kSecValueData: Data(token.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        SecItemAdd(item.merging(attributes) { $1 } as CFDictionary, nil)
    }
}
