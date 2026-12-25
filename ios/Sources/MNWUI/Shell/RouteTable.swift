import Foundation

struct RouteMatch {
    let route: ManifestRoute
    let params: [String: String]
}

/// Finds the manifest route for a URL. The rules match packages/bridge/src/routes.ts and all
/// platforms are tested against packages/bridge/fixtures/routes.json.
struct RouteTable {
    private let routes: [(route: ManifestRoute, parts: [String])]

    init(routes: [ManifestRoute]) {
        self.routes = routes.map { ($0, Self.split($0.pattern)) }
    }

    func match(_ url: String) -> RouteMatch? {
        let segments = Self.split(Self.path(of: url)).map { $0.removingPercentEncoding ?? $0 }
        var best: (match: RouteMatch, rank: [Int])?
        for (route, parts) in routes {
            guard let (params, rank) = Self.match(parts, segments) else { continue }
            if best == nil || best!.rank.lexicographicallyPrecedes(rank) {
                best = (RouteMatch(route: route, params: params), rank)
            }
        }
        return best?.match
    }

    static func path(of url: String) -> String {
        String(url.prefix { $0 != "?" && $0 != "#" })
    }

    private static func split(_ path: String) -> [String] {
        path.split(separator: "/").map(String.init)
    }

    private static func match(_ parts: [String], _ segments: [String]) -> (params: [String: String], rank: [Int])? {
        var params: [String: String] = [:]
        var rank: [Int] = []
        for (index, part) in parts.enumerated() {
            if part == "*" {
                params["*"] = segments.dropFirst(index).joined(separator: "/")
                return (params, rank + [1])
            }
            guard index < segments.count else { return nil }
            if part.hasPrefix(":") {
                params[String(part.dropFirst())] = segments[index]
                rank.append(2)
            } else if part == segments[index] {
                rank.append(3)
            } else {
                return nil
            }
        }
        return parts.count == segments.count ? (params, rank + [4]) : nil
    }
}
