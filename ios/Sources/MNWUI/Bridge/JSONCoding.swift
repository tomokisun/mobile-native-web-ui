import Foundation

/// A failure that crosses the bridge with a machine-readable code.
public struct BridgeError: Error, Equatable {
    public let code: String
    public let message: String

    public init(code: String, message: String) {
        self.code = code
        self.message = message
    }
}

/// Contract types read and write the Foundation objects WebKit already produces,
/// which avoids a trip through JSON text for every message.
public protocol JSONModel {
    init(json: [String: Any]) throws
    var json: [String: Any] { get }
}

extension JSONModel {
    public var jsonValue: Any { json }

    public init(jsonValue: Any) throws {
        guard let object = jsonValue as? [String: Any] else {
            throw BridgeError(code: "bad_params", message: "\(Self.self) must be an object")
        }
        try self.init(json: object)
    }
}

public protocol JSONEnum: RawRepresentable where RawValue == String {}

extension JSONEnum {
    public var jsonValue: Any { rawValue }

    public init(jsonValue: Any) throws {
        guard let raw = jsonValue as? String, let value = Self(rawValue: raw) else {
            throw BridgeError(code: "bad_params", message: "\(Self.self): \(jsonValue)")
        }
        self = value
    }
}

/// Field access shared by the generated types.
public enum JSONField {
    private static func present(_ json: [String: Any], _ key: String) -> Any? {
        guard let value = json[key], !(value is NSNull) else { return nil }
        return value
    }

    private static func invalid(_ key: String) -> BridgeError {
        BridgeError(code: "bad_params", message: "missing or invalid field: \(key)")
    }

    public static func value<T>(_ json: [String: Any], _ key: String) throws -> T {
        guard let value = json[key] as? T else { throw invalid(key) }
        return value
    }

    public static func valueIfPresent<T>(_ json: [String: Any], _ key: String) throws -> T? {
        guard let raw = present(json, key) else { return nil }
        guard let value = raw as? T else { throw invalid(key) }
        return value
    }

    public static func model<T: JSONModel>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T {
        guard let raw = present(json, key) else { throw invalid(key) }
        return try T(jsonValue: raw)
    }

    public static func modelIfPresent<T: JSONModel>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T? {
        try present(json, key).map(T.init(jsonValue:))
    }

    public static func array<T: JSONModel>(_ json: [String: Any], _ key: String, _: T.Type) throws -> [T] {
        guard let raw = present(json, key) as? [Any] else { throw invalid(key) }
        return try raw.map(T.init(jsonValue:))
    }

    public static func arrayIfPresent<T: JSONModel>(_ json: [String: Any], _ key: String, _ type: T.Type) throws -> [T]? {
        present(json, key) == nil ? nil : try array(json, key, type)
    }

    public static func model<T: JSONEnum>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T {
        guard let raw = present(json, key) else { throw invalid(key) }
        return try T(jsonValue: raw)
    }

    public static func modelIfPresent<T: JSONEnum>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T? {
        try present(json, key).map(T.init(jsonValue:))
    }

    public static func array<T: JSONEnum>(_ json: [String: Any], _ key: String, _: T.Type) throws -> [T] {
        guard let raw = present(json, key) as? [Any] else { throw invalid(key) }
        return try raw.map(T.init(jsonValue:))
    }

    public static func arrayIfPresent<T: JSONEnum>(_ json: [String: Any], _ key: String, _ type: T.Type) throws -> [T]? {
        present(json, key) == nil ? nil : try array(json, key, type)
    }
}
