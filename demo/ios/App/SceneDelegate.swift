import MNWUI
import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var shell: Shell!
    private var debugServer: DebugServer?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let defaults = UserDefaults.standard
        let isFresh = defaults.bool(forKey: "demoReset")
        if isFresh { DemoReset.run() }

        var configuration = ShellConfiguration(webDirectory: Bundle.main.url(forResource: "dist", withExtension: nil)!)
        configuration.session = DemoSession.shared
        configuration.nativeScreens["demoNative"] = { _ in NativeDemoViewController() }
        if let address = defaults.string(forKey: "demoUpdateURL"), let url = URL(string: address), let key = defaults.string(forKey: "demoUpdateKey") {
            configuration.updates = UpdateConfiguration(url: url, publicKey: key)
        }
        configuration.onMetric = { metric in
            NSLog("demo: %@", "\(metric.name) " + metric.fields.map { "\($0.key)=\($0.value)" }.sorted().joined(separator: " "))
        }
        NSLog("demo: scene connects, session %@, saved screens: %@", session.persistentIdentifier, session.stateRestorationActivity?.activityType ?? "none")
        shell = Shell(configuration: configuration, restoring: isFresh ? nil : session.stateRestorationActivity)

        let window = UIWindow(windowScene: scene)
        window.rootViewController = shell.rootViewController
        window.makeKeyAndVisible()
        self.window = window
        shell.start(in: window)

        #if DEBUG
        if defaults.bool(forKey: "demoDebugServer") {
            let commands = DebugCommands(shell: shell, window: window)
            debugServer = DebugServer { await commands.run($0) }
            try? debugServer?.start()
        }
        #endif
        options.urlContexts.first.map { shell.open($0.url) }
    }

    func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
        NSLog("demo: scene asked for its screens")
        #if DEBUG
        // Temporary: tells what the shell saves from what the system does with it.
        if UserDefaults.standard.bool(forKey: "demoPlainActivity") {
            let activity = NSUserActivity(activityType: "dev.mnwui.stacks")
            activity.userInfo = ["plain": true]
            return activity
        }
        #endif
        return shell.stateRestorationActivity
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        contexts.first.map { shell.open($0.url) }
    }
}
