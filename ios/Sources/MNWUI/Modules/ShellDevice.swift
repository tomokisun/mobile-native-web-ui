import AVFoundation
import CoreLocation
import LocalAuthentication
import PhotosUI
import UIKit
import UserNotifications

/// App Store Connect wants NSCameraUsageDescription and NSLocationWhenInUseUsageDescription in the
/// Info.plist of every app that contains this code, and NSFaceIDUsageDescription where `authenticate` is used.
final class ShellDevice: DeviceModule {
    private unowned let shell: Shell
    /// Delegates of system pickers are weak, so the one in use is held here.
    private var active: AnyObject?
    init(shell: Shell) { self.shell = shell }

    /// iOS ends an app that asks for something its Info.plist does not explain.
    static func requirePurpose(_ key: String, in info: [String: Any]? = Bundle.main.infoDictionary) throws {
        guard let purpose = info?[key] as? String, !purpose.allSatisfy(\.isWhitespace) else {
            throw BridgeError(code: "unavailable", message: "Info.plist has no \(key)")
        }
    }

    func share(_ params: ShareParams, from screen: ScreenHandle) async -> ShareResult {
        var items: [Any] = []
        if let text = params.text { items.append(text) }
        if let url = params.url.flatMap({ URL(string: $0) }) { items.append(url) }
        guard !items.isEmpty else { return ShareResult(completed: false) }
        return await withCheckedContinuation { continuation in
            let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
            sheet.title = params.title
            var continuation: CheckedContinuation<ShareResult, Never>? = continuation
            sheet.completionWithItemsHandler = { activity, completed, _, _ in
                // Called once per attempt; the sheet stays open when an activity is cancelled.
                guard completed || activity == nil else { return }
                continuation?.resume(returning: ShareResult(completed: completed))
                continuation = nil
            }
            let presenter = shell.topViewController
            sheet.popoverPresentationController?.sourceView = presenter.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
            presenter.present(sheet, animated: true)
        }
    }

    func pickImage(_ params: PickImageParams, from screen: ScreenHandle) async throws -> PickImageResult {
        let images: [UIImage]
        switch params.source {
        case .camera:
            guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
                throw BridgeError(code: "unavailable", message: "no camera")
            }
            try Self.requirePurpose("NSCameraUsageDescription")
            images = await withCheckedContinuation { continuation in
                let picker = UIImagePickerController()
                picker.sourceType = .camera
                let delegate = CameraDelegate { continuation.resume(returning: $0.map { [$0] } ?? []) }
                active = delegate
                picker.delegate = delegate
                shell.topViewController.present(picker, animated: true)
            }
        case .library:
            let results = await withCheckedContinuation { continuation in
                var configuration = PHPickerConfiguration()
                configuration.filter = .images
                configuration.selectionLimit = params.multiple == true ? 0 : 1
                let picker = PHPickerViewController(configuration: configuration)
                let delegate = LibraryDelegate { continuation.resume(returning: $0) }
                active = delegate
                picker.delegate = delegate
                picker.presentationController?.delegate = delegate
                shell.topViewController.present(picker, animated: true)
            }
            var loaded: [UIImage] = []
            for result in results {
                if let image = await Self.load(result.itemProvider) { loaded.append(image) }
            }
            images = loaded
        }
        active = nil
        return PickImageResult(images: try images.map { try publish($0, maxSize: params.maxSize ?? 2048) })
    }

    private static func load(_ provider: NSItemProvider) async -> UIImage? {
        await withCheckedContinuation { continuation in
            provider.loadObject(ofClass: UIImage.self) { image, _ in continuation.resume(returning: image as? UIImage) }
        }
    }

    private func publish(_ image: UIImage, maxSize: Double) throws -> PickedImage {
        let pixels = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
        let ratio = min(1, maxSize / max(pixels.width, pixels.height))
        let size = CGSize(width: (pixels.width * ratio).rounded(), height: (pixels.height * ratio).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        // Drawing also bakes in the EXIF orientation.
        let data = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.85) { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        return PickedImage(url: try shell.environment.assets.publish(data, extension: "jpg"), width: size.width, height: size.height)
    }

    func getPosition(from screen: ScreenHandle) async throws -> Position {
        guard try await requestPermission(PermissionParams(name: .location), from: screen).status == .granted else {
            throw BridgeError(code: "permission_denied", message: "location")
        }
        let request = LocationRequest()
        active = request
        defer { active = nil }
        let location = try await request.position()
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
        if context.biometryType == .faceID { try Self.requirePurpose("NSFaceIDUsageDescription") }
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
            try Self.requirePurpose("NSCameraUsageDescription")
            return PermissionResult(status: await AVCaptureDevice.requestAccess(for: .video) ? .granted : .denied)
        case .location:
            try Self.requirePurpose("NSLocationWhenInUseUsageDescription")
            let request = LocationRequest()
            active = request
            defer { active = nil }
            return PermissionResult(status: await request.permission())
        case .notifications:
            let granted = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
            return PermissionResult(status: granted ? .granted : .denied)
        }
    }
}

private final class CameraDelegate: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    private let completion: (UIImage?) -> Void
    init(completion: @escaping (UIImage?) -> Void) { self.completion = completion }

    func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        picker.dismiss(animated: true)
        completion(info[.originalImage] as? UIImage)
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        completion(nil)
    }
}

private final class LibraryDelegate: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
    private var completion: (([PHPickerResult]) -> Void)?
    init(completion: @escaping ([PHPickerResult]) -> Void) { self.completion = completion }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        finish(results)
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish([]) }

    private func finish(_ results: [PHPickerResult]) {
        completion?(results)
        completion = nil
    }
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
