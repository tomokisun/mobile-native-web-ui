import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var navigator: ShellNavigator?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        let navigator = ShellNavigator(window: window)
        window.rootViewController = navigator.navigationController
        window.makeKeyAndVisible()
        navigator.start(rootURL: "/list?n=200")
        self.window = window
        self.navigator = navigator
    }
}
