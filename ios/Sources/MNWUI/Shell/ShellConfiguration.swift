import UIKit

/// Issues access tokens and runs the app's login flow.
@MainActor
public protocol SessionProvider: AnyObject {
    /// Who is logged in, by an id that never changes. Nil when logged out. With it, writes that wait for a connection
    /// survive when the same user logs in again; without it every login and logout drops them.
    var userID: String? { get }
    /// `AccessToken()` when logged out.
    func accessToken(forceRefresh: Bool) async throws -> AccessToken
    /// Returns whether the user is logged in afterwards.
    func login(from viewController: UIViewController) async throws -> Bool
    func logout() async throws
}

extension SessionProvider {
    public var userID: String? { nil }
}

/// Text the shell shows itself.
public struct ShellStrings {
    public var errorTitle: String
    public var errorMessage: String
    public var retry: String
    public var cancel: String
    public var done: String
    public var close: String

    public init(errorTitle: String, errorMessage: String, retry: String, cancel: String, done: String, close: String) {
        self.errorTitle = errorTitle
        self.errorMessage = errorMessage
        self.retry = retry
        self.cancel = cancel
        self.done = done
        self.close = close
    }

    /// The words in a language of the SDK, or in English when it does not have `locale`.
    public static func standard(for locale: String) -> ShellStrings {
        all[Languages.bestMatch(Array(all.keys), for: locale) ?? "en"]!
    }
}

/// What a native replacement for a web screen gets.
@MainActor
public struct NativeScreenContext {
    public let screen: ScreenHandle
    public let params: [String: String]
    public let shell: Shell
}

/// Where signed web bundles come from. Publish them with `mnwui-release`.
public struct UpdateConfiguration {
    /// Address of `release.json`.
    public var url: URL
    /// The key printed by `mnwui-release keygen`.
    public var publicKey: String
    /// Checks run after launch and when the app returns to the foreground, at most this often.
    public var checkInterval: Duration

    public init(url: URL, publicKey: String, checkInterval: Duration = .seconds(3600)) {
        self.url = url
        self.publicKey = publicKey
        self.checkInterval = checkInterval
    }
}

public struct ShellConfiguration {
    /// The Vite build output, with `mnwui.json` in it.
    public var webDirectory: URL
    /// Replaces `mnwui.json`.
    public var manifest: Manifest?
    /// Loads the web app from a Vite dev server instead of the bundle. Release builds ignore it.
    public var devServer: URL?
    /// Resolves relative URLs of `external` routes.
    public var externalBaseURL: URL?
    /// The push starts after this long even if the screen has not reported ready.
    public var readyTimeout: Duration = .milliseconds(150)
    /// Screens from the top of each stack that keep their WebView.
    public var liveWindow = 2
    /// WebViews waiting with the runtime evaluated.
    public var spareCount = 1
    /// Without it the app only runs the bundle it ships with.
    public var updates: UpdateConfiguration?
    public var session: SessionProvider?
    /// Shows a banner for notifications that arrive while the app is in front.
    public var showsNotificationsInForeground = true
    /// Native screens by the `native` name in the manifest.
    public var nativeScreens: [String: @MainActor (NativeScreenContext) -> UIViewController] = [:]
    /// Replaces or wraps bridge modules.
    public var configureModules: (@MainActor (inout NativeModuleSet) -> Void)?
    /// The app's own bridge modules. Keep the shell `unowned` in them.
    public var extensions: (@MainActor (Shell) -> [any NativeExtension])?
    public var onMetric: ((ShellMetric) -> Void)?
    /// Sends speed and errors in production. Nothing is sent without it, or from a dev server.
    public var telemetry: TelemetryConfiguration?
    /// The shell's own words in a language, given as a tag such as `en` or `zh-Hant`.
    public var strings: (_ locale: String) -> ShellStrings = ShellStrings.standard(for:)
    /// Comes before the colour of the web's theme.
    public var tintColor: UIColor?
    /// Colours the bars like the web, when `mnwui({ theme })` is set.
    public var followsWebTheme = true

    public init(webDirectory: URL) {
        self.webDirectory = webDirectory
    }
}
