import Foundation
import Security

/// Small secrets, readable only on this device after the first unlock.
final class KeychainStorage: StorageModule {
    private let service: String

    init(service: String = (Bundle.main.bundleIdentifier ?? "app") + ".mnwui") {
        self.service = service
    }

    private func query(_ key: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: key]
    }

    func get(_ params: StorageKeyParams, from screen: ScreenHandle) throws -> StorageValue {
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query(params.key).merging([kSecReturnData: true]) { $1 } as CFDictionary, &item)
        if status == errSecItemNotFound { return StorageValue() }
        try check(status)
        return StorageValue(value: (item as? Data).map { String(decoding: $0, as: UTF8.self) })
    }

    func set(_ params: StorageSetParams, from screen: ScreenHandle) throws {
        let data = Data(params.value.utf8)
        let status = SecItemUpdate(query(params.key) as CFDictionary, [kSecValueData: data] as CFDictionary)
        guard status == errSecItemNotFound else { return try check(status) }
        let item = query(params.key).merging([
            kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]) { $1 }
        try check(SecItemAdd(item as CFDictionary, nil))
    }

    func remove(_ params: StorageKeyParams, from screen: ScreenHandle) throws {
        let status = SecItemDelete(query(params.key) as CFDictionary)
        if status != errSecItemNotFound { try check(status) }
    }

    private func check(_ status: OSStatus) throws {
        guard status != errSecSuccess else { return }
        throw BridgeError(code: "storage_failed", message: SecCopyErrorMessageString(status, nil) as String? ?? "\(status)")
    }
}
