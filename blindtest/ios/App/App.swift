import MNWUI
import SwiftUI
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

/// Draws the same app twice: `-variant native` with SwiftUI, `-variant sdk` with the shell and React.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var shell: Shell?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        self.window = window
        if UserDefaults.standard.string(forKey: "variant") == "native" {
            window.rootViewController = UIHostingController(rootView: NativeApp())
            window.makeKeyAndVisible()
        } else {
            let shell = Shell(configuration: ShellConfiguration(webDirectory: Bundle.main.url(forResource: "dist", withExtension: nil)!))
            window.rootViewController = shell.rootViewController
            window.makeKeyAndVisible()
            shell.start(in: window)
            self.shell = shell
        }
    }
}
