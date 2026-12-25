import UniformTypeIdentifiers
import WebKit

/// Serves the web bundle from `mnwui://app/`, so every WebView shares one origin and works offline.
/// Files the shell hands to the web, such as picked images, live under `/__mnwui/files/`.
final class AssetSchemeHandler: NSObject, WKURLSchemeHandler {
    static let filesPath = "/__mnwui/files/"

    private let root: URL
    let filesDirectory: URL

    init(root: URL, filesDirectory: URL = FileManager.default.temporaryDirectory.appending(path: "mnwui-files", directoryHint: .isDirectory)) {
        self.root = root.resolvingSymlinksInPath()
        self.filesDirectory = filesDirectory
        try? FileManager.default.removeItem(at: filesDirectory)
        try? FileManager.default.createDirectory(at: filesDirectory, withIntermediateDirectories: true)
    }

    /// Stores data and returns the URL the web can load it from.
    func publish(_ data: Data, extension ext: String) throws -> String {
        let name = "\(UUID().uuidString).\(ext)"
        try data.write(to: filesDirectory.appending(path: name))
        return Self.filesPath + name
    }

    func file(for path: String) -> URL? {
        let directory: URL
        let relative: String
        if path.hasPrefix(Self.filesPath) {
            directory = filesDirectory.resolvingSymlinksInPath()
            relative = String(path.dropFirst(Self.filesPath.count))
        } else {
            directory = root
            relative = path.isEmpty || path == "/" ? "index.html" : String(path.dropFirst())
        }
        let file = directory.appending(path: relative).standardizedFileURL
        return file.path.hasPrefix(directory.path + "/") ? file : nil
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let file = file(for: url.path(percentEncoded: false)),
              let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        task.didReceive(HTTPURLResponse(
            url: url, statusCode: 200, httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": mime, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        )!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
