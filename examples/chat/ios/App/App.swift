import MNWUI
import MNWUIDevice
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var shell: Shell?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        var configuration = ShellConfiguration(webDirectory: Bundle.main.url(forResource: "dist", withExtension: nil)!)
        configuration.extensions = { deviceExtensions($0) }
        #if DEBUG
        configuration.devServer = ProcessInfo.processInfo.environment["DEV_SERVER"].flatMap(URL.init(string:))
        configuration.onMetric = { metric in
            NSLog("chat: %@", "\(metric.name) " + metric.fields.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: " "))
        }
        for name in [UIApplication.didBecomeActiveNotification, UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification, UIApplication.willEnterForegroundNotification] {
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { _ in NSLog("chat: %@", name.rawValue) }
        }
        #endif

        let startsFresh = UserDefaults.standard.bool(forKey: "startsFresh")
        let shell = Shell(configuration: configuration, restoring: startsFresh ? nil : session.stateRestorationActivity)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = shell.rootViewController
        window.makeKeyAndVisible()
        shell.start(in: window)
        self.shell = shell
        self.window = window
    }

    func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
        shell?.stateRestorationActivity
    }
}
