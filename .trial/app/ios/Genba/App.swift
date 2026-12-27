import MNWUI
import SwiftUI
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
        configuration.session = Session()
        configuration.nativeScreens["about"] = { _ in UIHostingController(rootView: AboutView()) }
        #if DEBUG
        configuration.devServer = ProcessInfo.processInfo.environment["DEV_SERVER"].flatMap(URL.init(string:))
        #endif

        let shell = Shell(configuration: configuration, restoring: session.stateRestorationActivity)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = shell.rootViewController
        window.makeKeyAndVisible()
        shell.start(in: window)
        self.shell = shell
        self.window = window
        if let url = options.urlContexts.first?.url { shell.open(url) }
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        if let url = contexts.first?.url { shell?.open(url) }
    }

    func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
        shell?.stateRestorationActivity
    }
}
