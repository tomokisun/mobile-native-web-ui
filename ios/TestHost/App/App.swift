import MNWUI
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private(set) static var shared: SceneDelegate!
    private(set) var metrics: [ShellMetric] = []

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        Self.shared = self
        window = (scene as? UIWindowScene).map(UIWindow.init(windowScene:))
        window?.rootViewController = UIViewController()
        window?.makeKeyAndVisible()
    }

    /// Each test gets a fresh shell in the same window.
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
