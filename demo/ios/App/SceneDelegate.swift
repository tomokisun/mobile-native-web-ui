import MNWUI
import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var shell: Shell!
    private var debugServer: DebugServer?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let defaults = UserDefaults.standard
        if defaults.bool(forKey: "demoReset") { DemoReset.run() }

        var configuration = ShellConfiguration(webDirectory: Bundle.main.url(forResource: "web", withExtension: nil)!)
        configuration.session = DemoSession.shared
        configuration.nativeScreens["demoNative"] = { _ in NativeDemoViewController() }
        shell = Shell(configuration: configuration)

        let window = UIWindow(windowScene: scene)
        window.rootViewController = shell.rootViewController
        window.makeKeyAndVisible()
        self.window = window
        shell.start(in: window)

        #if DEBUG
        if defaults.bool(forKey: "demoDebugServer") {
            let commands = DebugCommands(shell: shell, window: window)
            debugServer = DebugServer { commands.run($0) }
            try? debugServer?.start()
        }
        #endif
        options.urlContexts.first.map { shell.open($0.url) }
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        contexts.first.map { shell.open($0.url) }
    }
}
