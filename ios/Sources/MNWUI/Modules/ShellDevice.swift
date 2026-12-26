import AVFoundation
import CoreLocation
import ImageIO
import LocalAuthentication
import PhotosUI
import UIKit
import UniformTypeIdentifiers
import UserNotifications

/// App Store Connect wants NSCameraUsageDescription and NSLocationWhenInUseUsageDescription in the
/// Info.plist of every app that contains this code, and NSFaceIDUsageDescription where `authenticate` is used.
final class ShellDevice: DeviceModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func share(_ params: ShareParams, from screen: ScreenHandle) async -> ShareResult {
        var items: [Any] = []
        if let text = params.text { items.append(text) }
        if let url = params.url.flatMap({ URL(string: $0) }) { items.append(url) }
        guard !items.isEmpty else { return ShareResult(completed: false) }
        await shell.presentationsSettle()
        return await withCheckedContinuation { continuation in
            let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
            sheet.title = params.title
            let answer = Answer(continuation, otherwise: ShareResult(completed: false))
            sheet.completionWithItemsHandler = { activity, completed, _, _ in
                // Called once per attempt; the sheet stays open when an activity is cancelled.
                guard completed || activity == nil else { return }
                answer.send(ShareResult(completed: completed))
            }
            let presenter = shell.topViewController
            sheet.popoverPresentationController?.sourceView = presenter.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
            presenter.present(sheet, animated: true)
        }
    }

    func pickImage(_ params: PickImageParams, from screen: ScreenHandle) async throws -> PickImageResult {
        let maxSize = params.maxSize ?? 2048
        guard maxSize >= 1 else { throw BridgeError(code: "bad_params", message: "maxSize: \(maxSize)") }
        await shell.presentationsSettle()
        var images: [JPEG] = []
        switch params.source {
        case .camera:
            guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
                throw BridgeError(code: "unavailable", message: "no camera")
            }
            try Purpose.require(Purpose.camera)
            let photo: UIImage? = await withCheckedContinuation { continuation in
                let answer = Answer(continuation, otherwise: nil)
                let picker = UIImagePickerController()
                picker.sourceType = .camera
                picker.delegate = picker.hold(CameraDelegate(answer: answer))
                shell.topViewController.present(picker, animated: true)
            }
            if let photo { images.append(await Task.detached { JPEG(photo, maxSize: maxSize) }.value) }
        case .library:
            let results: [PHPickerResult] = await withCheckedContinuation { continuation in
                let answer = Answer(continuation, otherwise: [])
                var configuration = PHPickerConfiguration()
                configuration.filter = .images
                configuration.selectionLimit = params.multiple == true ? 0 : 1
                let picker = PHPickerViewController(configuration: configuration)
                let delegate = picker.hold(LibraryDelegate(answer: answer))
                picker.delegate = delegate
                picker.presentationController?.delegate = delegate
                shell.topViewController.present(picker, animated: true)
            }
            // One at a time: a full photo takes about 50 MB once decoded.
            for result in results {
                if let image = await Self.load(result.itemProvider, maxSize: maxSize) { images.append(image) }
            }
        }
        return PickImageResult(images: try images.map {
            PickedImage(url: try shell.environment.assets.publish($0.data, extension: "jpg"), width: $0.size.width, height: $0.size.height)
        })
    }

    private static func load(_ provider: NSItemProvider, maxSize: Double) async -> JPEG? {
        await withCheckedContinuation { continuation in
            // The file is gone once this closure returns.
            _ = provider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { file, _ in
                continuation.resume(returning: file.flatMap { JPEG(file: $0, maxSize: maxSize) })
            }
        }
    }

    func getPosition(from screen: ScreenHandle) async throws -> Position {
        guard try await requestPermission(PermissionParams(name: .location), from: screen).status == .granted else {
            throw BridgeError(code: "permission_denied", message: "location")
        }
        let location = try await LocationRequest().position()
        return Position(
            latitude: location.coordinate.latitude, longitude: location.coordinate.longitude,
            accuracy: location.horizontalAccuracy, timestamp: location.timestamp.timeIntervalSince1970 * 1000
        )
    }

    func authenticate(_ params: AuthenticateParams, from screen: ScreenHandle) async throws -> AuthenticateResult {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            throw BridgeError(code: "unavailable", message: "no biometrics or passcode")
        }
        if context.biometryType == .faceID { try Purpose.require(Purpose.faceID) }
        let success = (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: params.reason)) ?? false
        return AuthenticateResult(success: success)
    }

    func getPermission(_ params: PermissionParams, from screen: ScreenHandle) async -> PermissionResult {
        switch params.name {
        case .camera:
            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized: return PermissionResult(status: .granted)
            case .notDetermined: return PermissionResult(status: .undetermined)
            default: return PermissionResult(status: .denied)
            }
        case .location:
            return PermissionResult(status: LocationRequest.status(CLLocationManager().authorizationStatus))
        case .notifications:
            switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
            case .authorized, .provisional, .ephemeral: return PermissionResult(status: .granted)
            case .notDetermined: return PermissionResult(status: .undetermined)
            default: return PermissionResult(status: .denied)
            }
        }
    }

    func requestPermission(_ params: PermissionParams, from screen: ScreenHandle) async throws -> PermissionResult {
        let current = await getPermission(params, from: screen)
        guard current.status == .undetermined else { return current }
        switch params.name {
        case .camera:
            try Purpose.require(Purpose.camera)
            return PermissionResult(status: await AVCaptureDevice.requestAccess(for: .video) ? .granted : .denied)
        case .location:
            try Purpose.require(Purpose.location)
            return PermissionResult(status: await LocationRequest().permission())
        case .notifications:
            let granted = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
            return PermissionResult(status: granted ? .granted : .denied)
        }
    }
}

/// A picked image, never larger than the web asked for.
struct JPEG: Sendable {
    let data: Data
    let size: CGSize

    /// Reads a photo at the size it is needed, with its EXIF orientation applied.
    init?(file: URL, maxSize: Double) {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: min(maxSize, 100_000),
        ]
        guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let data = UIImage(cgImage: image).jpegData(compressionQuality: 0.85) else { return nil }
        self.data = data
        size = CGSize(width: image.width, height: image.height)
    }

    init(_ image: UIImage, maxSize: Double) {
        let pixels = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
        let ratio = min(1, maxSize / max(pixels.width, pixels.height))
        let size = CGSize(width: max(1, (pixels.width * ratio).rounded()), height: max(1, (pixels.height * ratio).rounded()))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        // Drawing also bakes in the EXIF orientation.
        data = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.85) { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        self.size = size
    }
}

private extension UIViewController {
    /// Pickers do not keep their delegate. Held here, it goes away with the picker and answers the web.
    func hold<Delegate: AnyObject>(_ delegate: Delegate) -> Delegate {
        objc_setAssociatedObject(self, Unmanaged.passUnretained(delegate).toOpaque(), delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return delegate
    }
}

private final class CameraDelegate: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    private let answer: Answer<UIImage?>
    init(answer: Answer<UIImage?>) { self.answer = answer }

    func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        picker.dismiss(animated: true)
        answer.send(info[.originalImage] as? UIImage)
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        answer.send(nil)
    }
}

private final class LibraryDelegate: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
    private let answer: Answer<[PHPickerResult]>
    init(answer: Answer<[PHPickerResult]>) { self.answer = answer }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        answer.send(results)
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { answer.send([]) }
}

@MainActor
private final class LocationRequest: NSObject, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var locationContinuation: CheckedContinuation<CLLocation, Error>?
    private var permissionContinuation: CheckedContinuation<PermissionStatus, Never>?

    static func status(_ status: CLAuthorizationStatus) -> PermissionStatus {
        switch status {
        case .authorizedAlways, .authorizedWhenInUse: .granted
        case .notDetermined: .undetermined
        default: .denied
        }
    }

    func position() async throws -> CLLocation {
        try await withCheckedThrowingContinuation { continuation in
            locationContinuation = continuation
            manager.delegate = self
            manager.requestLocation()
        }
    }

    func permission() async -> PermissionStatus {
        await withCheckedContinuation { continuation in
            permissionContinuation = continuation
            manager.delegate = self
            manager.requestWhenInUseAuthorization()
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = Self.status(manager.authorizationStatus)
        guard status != .undetermined else { return }
        permissionContinuation?.resume(returning: status)
        permissionContinuation = nil
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        locationContinuation?.resume(returning: location)
        locationContinuation = nil
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        locationContinuation?.resume(throwing: BridgeError(code: "location_failed", message: error.localizedDescription))
        locationContinuation = nil
    }
}

/// The texts in the Info.plist that say what the app wants something for.
enum Purpose {
    static let camera = "NSCameraUsageDescription"
    static let microphone = "NSMicrophoneUsageDescription"
    static let location = "NSLocationWhenInUseUsageDescription"
    static let faceID = "NSFaceIDUsageDescription"

    /// iOS ends an app that asks for something its Info.plist does not explain.
    static func require(_ key: String, in info: [String: Any]? = Bundle.main.infoDictionary) throws {
        guard let text = info?[key] as? String, !text.allSatisfy(\.isWhitespace) else {
            throw BridgeError(code: "unavailable", message: "Info.plist has no \(key)")
        }
    }
}
