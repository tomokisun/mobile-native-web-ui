import MNWUI
import UIKit
import UniformTypeIdentifiers

/// Clipboard, files and display: `configuration.extensions = { deviceExtensions($0) }`.
@MainActor
public func deviceExtensions(_ shell: Shell) -> [any NativeExtension] {
    [ShellClipboard(), ShellFiles(shell: shell), ShellDisplay()]
}

final class ShellClipboard: ClipboardModule {
    func read(from screen: ScreenHandle) -> ClipboardText { ClipboardText(text: UIPasteboard.general.string) }
    func write(_ params: ClipboardText, from screen: ScreenHandle) { UIPasteboard.general.string = params.text }
}

final class ShellFiles: FilesModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func pick(_ params: PickFilesParams, from screen: ScreenHandle) async throws -> PickFilesResult {
        let types = try (params.types ?? []).map(Self.type)
        let picked: [URL] = await shell.present(otherwise: []) { answer in
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: types.isEmpty ? [.item] : types, asCopy: true)
            picker.allowsMultipleSelection = params.multiple == true
            let delegate = DocumentDelegate(answer: answer)
            picker.delegate = delegate
            return (picker, delegate)
        }
        return PickFilesResult(files: try picked.map { file in
            let values = try file.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
            defer { try? FileManager.default.removeItem(at: file) }
            return PickedFile(
                url: try shell.publishFile(copying: file), name: file.lastPathComponent,
                type: values.contentType?.preferredMIMEType ?? "application/octet-stream", size: Double(values.fileSize ?? 0)
            )
        })
    }

    func save(_ params: FileSource, from screen: ScreenHandle) async throws -> FileResult {
        let file = try write(params)
        defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        let saved: [URL] = await shell.present(otherwise: []) { answer in
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            let delegate = DocumentDelegate(answer: answer)
            picker.delegate = delegate
            return (picker, delegate)
        }
        return FileResult(completed: !saved.isEmpty)
    }

    func share(_ params: FileSource, from screen: ScreenHandle) async throws -> FileResult {
        // The app that receives the file may read it after the sheet closed, so it stays until iOS clears the folder.
        let file = try write(params)
        return FileResult(completed: await shell.present(otherwise: false) { answer in
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.completionWithItemsHandler = { activity, completed, _, _ in
                // Called once per attempt; the sheet stays open when an activity is cancelled.
                if completed || activity == nil { answer.send(completed) }
            }
            return (sheet, nil)
        })
    }

    /// A copy under the name the user will see, in a folder of its own.
    private func write(_ source: FileSource) throws -> URL {
        let name = (source.name as NSString).lastPathComponent
        guard !["", ".", "..", "/"].contains(name) else { throw BridgeError(code: "bad_params", message: "name: \(source.name)") }
        let folder = FileManager.default.temporaryDirectory.appending(path: "mnwui-out/\(UUID().uuidString)", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appending(path: name)
        if let url = source.url {
            guard let published = shell.publishedFile(url) else { throw BridgeError(code: "bad_params", message: "not a file of the shell: \(url)") }
            try FileManager.default.copyItem(at: published, to: file)
        } else {
            guard let data = source.data.flatMap({ Data(base64Encoded: $0) }) else { throw BridgeError(code: "bad_params", message: "url or data is needed") }
            try data.write(to: file)
        }
        return file
    }

    static func type(_ mime: String) throws -> UTType {
        switch mime {
        case "*/*": return .item
        case "image/*": return .image
        case "video/*": return .movie
        case "audio/*": return .audio
        case "text/*": return .text
        default:
            guard let type = UTType(mimeType: mime) else { throw BridgeError(code: "bad_params", message: "types: \(mime)") }
            return type
        }
    }
}

private final class DocumentDelegate: NSObject, UIDocumentPickerDelegate {
    private let answer: Answer<[URL]>
    init(answer: Answer<[URL]>) { self.answer = answer }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { answer.send(urls) }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { answer.send([]) }
}

final class ShellDisplay: DisplayModule {
    func keepAwake(_ params: KeepAwakeParams, from screen: ScreenHandle) {
        guard let view = screen.viewController?.view else { return }
        let current = view.subviews.first { $0 is AwakeView }
        if !params.enabled { current?.removeFromSuperview() } else if current == nil { view.addSubview(AwakeView()) }
    }
}

/// Keeps the display on while it is in a window. That way a screen that is covered, on another
/// tab or closed stops counting by itself.
final class AwakeView: UIView {
    private static var visible = Set<ObjectIdentifier>() {
        didSet { UIApplication.shared.isIdleTimerDisabled = !visible.isEmpty }
    }

    init() {
        super.init(frame: .zero)
        isHidden = true
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    // UIKit calls this with no window before the view is freed.
    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { Self.visible.remove(ObjectIdentifier(self)) } else { Self.visible.insert(ObjectIdentifier(self)) }
    }
}
