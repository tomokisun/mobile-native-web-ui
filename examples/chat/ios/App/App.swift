import MNWUI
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
        #if DEBUG
        configuration.devServer = ProcessInfo.processInfo.environment["DEV_SERVER"].flatMap(URL.init(string:))
        configuration.onMetric = { metric in
            NSLog("chat: %@", "\(metric.name) " + metric.fields.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: " "))
        }
        #endif

        let startsFresh = UserDefaults.standard.bool(forKey: "startsFresh")
        let saved = session.stateRestorationActivity // PROBE
        NSLog("chat: PROBE connect fresh=%@ activity=%@ bytes=%d session=%@", "\(startsFresh)", saved?.activityType ?? "none", (saved?.userInfo?["json"] as? Data)?.count ?? -1, session.persistentIdentifier)
        let shell = Shell(configuration: configuration, restoring: startsFresh ? nil : session.stateRestorationActivity)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = shell.rootViewController
        window.makeKeyAndVisible()
        shell.start(in: window)
        self.shell = shell
        self.window = window
    }

    func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
        let activity = shell?.stateRestorationActivity // PROBE
        NSLog("chat: PROBE asked bytes=%d", (activity?.userInfo?["json"] as? Data)?.count ?? -1)
        return activity
    }
}
