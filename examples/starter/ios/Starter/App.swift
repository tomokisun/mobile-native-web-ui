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
        configuration.onMetric = { metric in say("\(metric.at / 1000) \(metric.name) \(metric.fields)") }
        configuration.nativeScreens["about"] = { _ in UIHostingController(rootView: AboutView()) }
        #if DEBUG
        configuration.devServer = ProcessInfo.processInfo.environment["DEV_SERVER"].flatMap(URL.init(string:))
        #endif

        let shell = Shell(configuration: configuration, restoring: session.stateRestorationActivity)
        let window = LoggingWindow(windowScene: scene)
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

/// Temporary: what the app gets, and when.
private func say(_ text: String) { NSLog("%@", "starter: \(text)" as NSString) }

private final class LoggingWindow: UIWindow {
    override func sendEvent(_ event: UIEvent) {
        for touch in event.allTouches ?? [] where touch.phase != .moved && touch.phase != .stationary {
            say("\(Date().timeIntervalSince1970) touch phase \(touch.phase.rawValue)")
        }
        super.sendEvent(event)
    }
}
