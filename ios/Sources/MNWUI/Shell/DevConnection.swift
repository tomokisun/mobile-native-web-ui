#if DEBUG
import UIKit

/// Tells the dev server about the stacks and the metrics, for its developer page. Release builds
/// neither contain this nor load a dev server.
@MainActor
final class DevConnection {
    private let url: URL
    private weak var shell: Shell?
    private var metrics: [[String: Any]] = []
    private var sending: Task<Void, Never>?
    private let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 3
        return URLSession(configuration: configuration)
    }()

    init(server: URL, shell: Shell) {
        url = server.appending(path: "__mnwui/dev/shell")
        self.shell = shell
        shell.metrics.observer = { [weak self] in self?.add($0) }
        shell.environment.onManifest = { [weak shell] in shell?.routes = RouteTable(routes: $0.routes) }
    }

    private func add(_ metric: ShellMetric) {
        if metric.name == "webview.warm" { drawFailedScreen() }
        let fields = metric.fields.mapValues { value -> Any in JSONSerialization.isValidJSONObject([value]) ? value : "\(value)" }
        metrics.append(["name": metric.name, "at": metric.at, "fields": fields])
        guard sending == nil else { return }
        sending = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(100))
            await self?.send()
        }
    }

    private func send() async {
        sending = nil
        guard let shell else { return }
        let status = shell.status
        let body: [String: Any] = [
            "device": ["platform": "ios", "osVersion": UIDevice.current.systemVersion, "model": UIDevice.current.name],
            "status": [
                "screens": status.screens.map {
                    ["id": $0.id, "url": $0.url, "phase": $0.phase.rawValue, "presentation": $0.presentation.rawValue, "isVisible": $0.isVisible] as [String: Any]
                },
                "liveWebViews": status.liveWebViews, "spareWebViews": status.spareWebViews, "warmSpareWebViews": status.warmSpareWebViews,
            ],
            "metrics": metrics,
        ]
        metrics = []
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        // The page of the dev server is a convenience, so nothing waits or retries when it is away.
        _ = try? await session.data(for: request)
    }

    /// The dev server is there again.
    private func drawFailedScreen() {
        Task { [weak shell] in
            // Not at once: a page that keeps failing would keep loading.
            try? await Task.sleep(for: .milliseconds(500))
            guard let screen = shell?.visibleScreen, screen.phase == .failed else { return }
            screen.load()
        }
    }
}
#endif
