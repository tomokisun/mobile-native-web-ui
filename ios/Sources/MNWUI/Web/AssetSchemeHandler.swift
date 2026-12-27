import UniformTypeIdentifiers
import WebKit

/// Serves the web bundle from `mnwui://app/`, so every WebView shares one origin and works offline.
/// Files the shell hands to the web, such as picked images, live under `/__mnwui/files/`.
final class AssetSchemeHandler: NSObject, WKURLSchemeHandler {
    static let filesPath = "/__mnwui/files/"

    private let root: URL
    let filesDirectory: URL
    /// Pages of a dev server are not on the origin of these files.
    var filesOrigin = ""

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
        return filesOrigin + Self.filesPath + name
    }

    func publish(copying file: URL) throws -> String {
        let name = file.pathExtension.isEmpty ? UUID().uuidString : "\(UUID().uuidString).\(file.pathExtension)"
        try FileManager.default.copyItem(at: file, to: filesDirectory.appending(path: name))
        return filesOrigin + Self.filesPath + name
    }

    /// The file behind a URL `publish` returned, as the page sees it: with or without the origin.
    func publishedFile(_ url: String) -> URL? {
        guard let path = URL(string: url)?.path(percentEncoded: false), path.hasPrefix(Self.filesPath), let file = file(for: path),
              FileManager.default.fileExists(atPath: file.path) else { return nil }
        return file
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
        var headers = ["Content-Type": mime, "Cache-Control": "no-cache", "Accept-Ranges": "bytes"]
        // Players read media in parts.
        let part = Self.part(task.request.value(forHTTPHeaderField: "Range"), of: data.count)
        if let part { headers["Content-Range"] = "bytes \(part.lowerBound)-\(part.upperBound - 1)/\(data.count)" }
        let body = part.map { data[$0] } ?? data
        headers["Content-Length"] = String(body.count)
        task.didReceive(HTTPURLResponse(url: url, statusCode: part == nil ? 200 : 206, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(body)
        task.didFinish()
    }

    /// The bytes a `Range` header asks for. Nil for anything but one satisfiable range, which gets the whole file.
    static func part(_ range: String?, of count: Int) -> Range<Int>? {
        guard let bounds = range?.wholeMatch(of: #/bytes=(\d*)-(\d*)/#)?.output else { return nil }
        let (first, last) = (Int(bounds.1), Int(bounds.2))
        let start = first ?? max(0, count - (last ?? 0))
        let end = first == nil ? count : min(last ?? count - 1, count - 1) + 1
        return start < end ? start..<end : nil
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
