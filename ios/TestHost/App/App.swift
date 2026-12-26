import MNWUI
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
        // UI tests launch the app with `-open /path`.
        if let path = UserDefaults.standard.string(forKey: "open") { shell?.open(URL(string: "app://\(path)")!) }
    }

    /// Each test gets a fresh shell in the same window.
    @discardableResult
    func startShell(restoring activity: NSUserActivity? = nil, _ customize: (inout ShellConfiguration) -> Void = { _ in }) -> Shell {
        var configuration = ShellConfiguration(webDirectory: Bundle.main.url(forResource: "dist", withExtension: nil)!)
        metrics = []
        configuration.onMetric = { [weak self] in self?.metrics.append($0) }
        customize(&configuration)
        window?.subviews.forEach { $0.removeFromSuperview() }
        let shell = Shell(configuration: configuration, restoring: activity)
        window?.rootViewController = shell.rootViewController
        shell.start(in: window!)
        return shell
    }
}
