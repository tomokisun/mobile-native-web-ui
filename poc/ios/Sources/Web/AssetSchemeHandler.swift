import UniformTypeIdentifiers
import WebKit

/// Serves the bundled web runtime (`web/` in the app bundle) from `mnwui://local/`,
/// so every WebView shares one fixed origin and works offline.
final class AssetSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "mnwui"
    static let origin = URL(string: "\(scheme)://local/")!
    static let entry = URL(string: "index.html", relativeTo: origin)!

    private let root: URL

    init(root: URL = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)) {
        self.root = root.standardizedFileURL
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return fail(task, URLError(.badURL)) }
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL

        // Refuse anything that escapes the bundled web directory.
        guard file.path.hasPrefix(root.path), let data = try? Data(contentsOf: file) else {
            return fail(task, URLError(.fileDoesNotExist))
        }
        let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let response = HTTPURLResponse(
            url: url, statusCode: 200, httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": mime, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        )!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func fail(_ task: WKURLSchemeTask, _ error: Error) {
        task.didFailWithError(error)
    }
}
