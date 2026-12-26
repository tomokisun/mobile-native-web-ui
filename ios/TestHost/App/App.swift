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
    private var gestures: GestureLog?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        Self.shared = self
        window = (scene as? UIWindowScene).map(UIWindow.init(windowScene:))
        window?.rootViewController = UIViewController()
        window?.makeKeyAndVisible()
        // The unit tests start their own; the UI tests use the app as it is.
        guard ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil else { return }
        shell = startShell {
            $0.nativeScreens["about"] = { _ in
                let screen = UIViewController()
                screen.view.backgroundColor = .systemBackground
                screen.title = "このアプリについて"
                return screen
            }
        }
        if ProcessInfo.processInfo.arguments.contains("-notifications") { shell?.open(URL(string: "app:///notifications")!) }
        if ProcessInfo.processInfo.arguments.contains("-gestures") { gestures = GestureLog(window!) }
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

/// Shows a UI test, in a label, which gesture recognizers of the app took a touch.
@MainActor
final class GestureLog: NSObject {
    private let window: UIWindow
    private let label = UILabel(frame: CGRect(x: 0, y: 0, width: 40, height: 10))
    private var watched = Set<ObjectIdentifier>()
    private var events: [String] = []

    init(_ window: UIWindow) {
        self.window = window
        super.init()
        label.isAccessibilityElement = true
        label.accessibilityIdentifier = "gestures"
        Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.look() } }
    }

    private func look() {
        if window.subviews.last !== label { window.addSubview(label) }
        watch(window)
        var pop = "no content pop"
        if #available(iOS 26, *), let stack = topStack(in: window.rootViewController), let recognizer = stack.interactiveContentPopGestureRecognizer {
            pop = "content pop enabled \(recognizer.isEnabled), delegate \(recognizer.delegate.map { "\(type(of: $0))" } ?? "none"), \(stack.viewControllers.count) screens"
        }
        label.accessibilityLabel = pop + "; " + events.joined(separator: ", ")
    }

    private func topStack(in controller: UIViewController?) -> UINavigationController? {
        if let stack = controller as? UINavigationController { return stack }
        if let tabs = controller as? UITabBarController { return topStack(in: tabs.selectedViewController) }
        for child in controller?.children ?? [] {
            if let stack = topStack(in: child) { return stack }
        }
        return nil
    }

    private func watch(_ view: UIView) {
        for recognizer in view.gestureRecognizers ?? [] where watched.insert(ObjectIdentifier(recognizer)).inserted {
            recognizer.addTarget(self, action: #selector(fired))
        }
        view.subviews.forEach(watch)
    }

    @objc private func fired(_ recognizer: UIGestureRecognizer) {
        let event = "\(type(of: recognizer)) of \(recognizer.view.map { "\(type(of: $0))" } ?? "-") \(recognizer.state.rawValue)"
        if events.last != event { events.append(event) }
    }
}
