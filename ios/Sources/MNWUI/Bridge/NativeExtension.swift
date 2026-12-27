/// A module an app or a library adds to the bridge. Write its TypeScript contract, let
/// `mnwui-codegen` turn it into a protocol, and list an implementation in
/// `ShellConfiguration.extensions`. The protocol already contains everything below.
@MainActor
public protocol NativeExtension: AnyObject {
    /// `scanner` in `native.scanner.scan()`.
    var extensionName: String { get }
    /// Capability version of every method.
    var extensionVersions: [String: Int] { get }
    func dispatch(_ method: String, _ params: [String: Any], from screen: ScreenHandle) async throws -> [String: Any]?
}

/// The app's own modules by name.
@MainActor
struct ExtensionSet {
    private let modules: [String: any NativeExtension]

    init(_ extensions: [any NativeExtension]) {
        let builtIn = Set(ContractCapabilities.versions.keys.map { $0.prefix { $0 != "." } })
        modules = Dictionary(extensions.map { ($0.extensionName, $0) }) { first, _ in
            fatalError("MNWUI: two extensions are named \(first.extensionName)")
        }
        for name in modules.keys where builtIn.contains(Substring(name)) {
            fatalError("MNWUI: the SDK already has a module named \(name). Use configureModules to replace it")
        }
    }

    var capabilities: [String: Int] {
        modules.values.reduce(into: [:]) { all, module in
            for (method, version) in module.extensionVersions { all["\(module.extensionName).\(method)"] = version }
        }
    }

    /// `method` is `module.method`. Nil when the module is not one of these.
    func find(_ method: String) -> (module: any NativeExtension, method: String)? {
        guard let dot = method.firstIndex(of: "."), let module = modules[String(method[..<dot])] else { return nil }
        return (module, String(method[method.index(after: dot)...]))
    }
}
