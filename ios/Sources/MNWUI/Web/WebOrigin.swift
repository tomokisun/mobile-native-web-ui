import WebKit

/// The one origin that may use the bridge: the bundle, or the dev server during development.
struct WebOrigin: Equatable {
    static let scheme = "mnwui"
    static let bundle = WebOrigin(url: URL(string: "\(scheme)://app/")!)

    let url: URL

    var entry: URL { url }

    func matches(_ origin: WKSecurityOrigin) -> Bool {
        origin.protocol == url.scheme && origin.host == url.host() && (origin.port == 0 ? nil : origin.port) == url.port
    }

    func contains(_ other: URL) -> Bool {
        other.scheme == url.scheme && other.host() == url.host() && other.port == url.port
    }
}
