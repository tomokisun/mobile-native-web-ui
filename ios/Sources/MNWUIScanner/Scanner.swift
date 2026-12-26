import AVFoundation
import MNWUI
import UIKit

/// QR codes and barcodes: `configuration.extensions = { scannerExtensions($0) }`.
/// The app's Info.plist needs NSCameraUsageDescription.
@MainActor
public func scannerExtensions(_ shell: Shell) -> [any NativeExtension] { [ShellScanner(shell: shell)] }

final class ShellScanner: ScannerModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func scan(_ params: ScanCodeParams, from screen: ScreenHandle) async throws -> ScanCodeResult {
        guard let camera = AVCaptureDevice.default(for: .video) else { throw BridgeError(code: "unavailable", message: "no camera") }
        // iOS ends an app that asks for the camera without saying why.
        guard Bundle.main.object(forInfoDictionaryKey: "NSCameraUsageDescription") != nil else {
            throw BridgeError(code: "unavailable", message: "NSCameraUsageDescription is missing in Info.plist")
        }
        guard await AVCaptureDevice.requestAccess(for: .video) else { throw BridgeError(code: "permission_denied", message: "camera") }
        let input = try AVCaptureDeviceInput(device: camera)
        let formats = params.formats.flatMap { $0.isEmpty ? nil : $0 } ?? CodeFormat.allCases
        let code = await shell.present(otherwise: ScannedCode?.none) { answer in
            let scanner = ScannerController(input: input, formats: formats, cancel: self.shell.configuration.strings.cancel) { answer.send($0) }
            scanner.modalPresentationStyle = .fullScreen
            return (scanner, nil)
        }
        return ScanCodeResult(code: code)
    }
}

extension CodeFormat {
    var objectType: AVMetadataObject.ObjectType {
        switch self {
        case .qr: .qr
        case .aztec: .aztec
        case .dataMatrix: .dataMatrix
        case .pdf417: .pdf417
        case .ean13: .ean13
        case .ean8: .ean8
        case .upcE: .upce
        case .code128: .code128
        case .code39: .code39
        case .itf: .itf14
        }
    }
}

/// A full-screen camera view with a cancel button.
final class ScannerController: UIViewController, @preconcurrency AVCaptureMetadataOutputObjectsDelegate {
    private let session = AVCaptureSession()
    private let output = AVCaptureMetadataOutput()
    private let preview: AVCaptureVideoPreviewLayer
    /// Starting and stopping the camera blocks.
    private let queue = DispatchQueue(label: "dev.mnwui.scanner")
    private let formats: [CodeFormat]
    private let cancel: String
    private var finish: ((ScannedCode?) -> Void)?

    init(input: AVCaptureDeviceInput, formats: [CodeFormat], cancel: String, finish: @escaping (ScannedCode?) -> Void) {
        self.formats = formats
        self.cancel = cancel
        self.finish = finish
        preview = AVCaptureVideoPreviewLayer(session: session)
        super.init(nibName: nil, bundle: nil)
        if session.canAddInput(input) { session.addInput(input) }
        if session.canAddOutput(output) { session.addOutput(output) }
        output.setMetadataObjectsDelegate(self, queue: .main)
        // Only available once the output is part of a session with a camera.
        output.metadataObjectTypes = formats.map(\.objectType).filter(output.availableMetadataObjectTypes.contains)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)

        var configuration = UIButton.Configuration.gray()
        configuration.title = cancel
        configuration.cornerStyle = .capsule
        configuration.baseForegroundColor = .white
        configuration.background.backgroundColor = .black.withAlphaComponent(0.5)
        let button = UIButton(configuration: configuration, primaryAction: UIAction { [weak self] _ in self?.close(with: nil) })
        button.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(button)
        NSLayoutConstraint.activate([
            button.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            button.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview.frame = view.layer.bounds
        guard let connection = preview.connection, let orientation = view.window?.windowScene?.interfaceOrientation else { return }
        let angle: CGFloat = switch orientation {
        case .landscapeLeft: 180
        case .landscapeRight: 0
        case .portraitUpsideDown: 270
        default: 90
        }
        if connection.isVideoRotationAngleSupported(angle) { connection.videoRotationAngle = angle }
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        queue.async { [session] in session.startRunning() }
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        queue.async { [session] in session.stopRunning() }
    }

    override func accessibilityPerformEscape() -> Bool {
        close(with: nil)
        return true
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        for case let object as AVMetadataMachineReadableCodeObject in objects {
            guard let text = object.stringValue else { continue }
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            return close(with: ScannedCode(text: text, format: formats.first { $0.objectType == object.type }))
        }
    }

    private func close(with code: ScannedCode?) {
        guard let finish else { return }
        self.finish = nil
        dismiss(animated: true) { finish(code) }
    }
}
