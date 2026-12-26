import MNWUI
import MNWUIDevice
import MNWUIOrganizer
import MNWUIScanner
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        PushNotifications.shared.install()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        PushNotifications.shared.didRegister(deviceToken: token)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        PushNotifications.shared.didFailToRegister(error: error)
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private(set) static var shared: SceneDelegate!
    private(set) var metrics: [ShellMetric] = []
    private var shell: Shell?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        Self.shared = self
        window = (scene as? UIWindowScene).map(UIWindow.init(windowScene:))
        window?.rootViewController = UIViewController()
        window?.makeKeyAndVisible()
        // The unit tests start their own; the UI tests use the app as it is.
        guard ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil else { return }
        shell = startShell()
        if ProcessInfo.processInfo.arguments.contains("-notifications") { shell?.open(URL(string: "app:///notifications")!) }
    }

    /// Each test gets a fresh shell in the same window.
    func startShell(restoring activity: NSUserActivity? = nil, _ customize: (inout ShellConfiguration) -> Void = { _ in }) -> Shell {
        var configuration = ShellConfiguration(webDirectory: Bundle.main.url(forResource: "dist", withExtension: nil)!)
        metrics = []
        configuration.extensions = { [Probe(shell: $0)] + deviceExtensions($0) + scannerExtensions($0) + organizerExtensions($0) }
        configuration.onMetric = { [weak self] in self?.metrics.append($0) }
        customize(&configuration)
        window?.subviews.forEach { $0.removeFromSuperview() }
        let shell = Shell(configuration: configuration, restoring: activity)
        window?.rootViewController = shell.rootViewController
        shell.start(in: window!)
        return shell
    }
}

/// What an app writes for the contract in integration/web/src/native.ts.
final class Probe: ProbeModule {
    private unowned let shell: Shell
    init(shell: Shell) { self.shell = shell }

    func tick(_ params: TickParams, from screen: ScreenHandle) async throws -> Tick {
        for index in 1...params.times { shell.send(.probeTick(Tick(index: index, screenUrl: screen.url)), to: screen) }
        return Tick(index: params.times, screenUrl: screen.url)
    }

    func note(_ params: NoteParams, from screen: ScreenHandle) async throws -> Note {
        let url = try shell.publishFile(Data(params.name.utf8), extension: "txt")
        guard let file = shell.publishedFile(url) else { throw BridgeError(code: "missing", message: url) }
        return Note(url: url, text: try String(contentsOf: file, encoding: .utf8))
    }

    func ask(from screen: ScreenHandle) async -> Note {
        await shell.present(otherwise: Note(url: "", text: "closed")) { answer in
            let controller = AskController()
            controller.answer = answer
            return (controller, nil)
        }
    }

    func fail(from screen: ScreenHandle) throws { throw BridgeError(code: "probe_failed", message: "as asked") }
}

final class AskController: UIViewController {
    var answer: Answer<Note>?
}
