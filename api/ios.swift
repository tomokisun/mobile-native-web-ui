// The public API of the Swift package MNWUI. Written by `npm run api`; do not edit.

// ios/Sources/MNWUI/Bridge/JSONCoding.swift
public struct BridgeError: Error, Equatable
  public let code: String
  public let message: String
  public init(code: String, message: String)
public protocol JSONModel
  init(json: [String: Any]) throws
  var json: [String: Any] { get }
extension JSONModel
  public var jsonValue: Any { get }
  public init(jsonValue: Any) throws
public protocol JSONEnum: RawRepresentable where RawValue == String
extension JSONEnum
  public var jsonValue: Any { get }
  public init(jsonValue: Any) throws
public enum JSONField
  public static func value<T>(_ json: [String: Any], _ key: String) throws -> T
  public static func valueIfPresent<T>(_ json: [String: Any], _ key: String) throws -> T?
  public static func model<T: JSONModel>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T
  public static func modelIfPresent<T: JSONModel>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T?
  public static func array<T: JSONModel>(_ json: [String: Any], _ key: String, _: T.Type) throws -> [T]
  public static func arrayIfPresent<T: JSONModel>(_ json: [String: Any], _ key: String, _ type: T.Type) throws -> [T]?
  public static func model<T: JSONEnum>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T
  public static func modelIfPresent<T: JSONEnum>(_ json: [String: Any], _ key: String, _: T.Type) throws -> T?
  public static func array<T: JSONEnum>(_ json: [String: Any], _ key: String, _: T.Type) throws -> [T]
  public static func arrayIfPresent<T: JSONEnum>(_ json: [String: Any], _ key: String, _ type: T.Type) throws -> [T]?

// ios/Sources/MNWUI/Bridge/NativeExtension.swift
@MainActor public protocol NativeExtension: AnyObject
  var extensionName: String { get }
  var extensionVersions: [String: Int] { get }
  func dispatch(_ method: String, _ params: [String: Any], from screen: ScreenHandle) async throws -> [String: Any]?

// ios/Sources/MNWUI/Modules/Answer.swift
public final class Answer<Value>
  public func send(_ value: Value)

// ios/Sources/MNWUI/Push/PushNotifications.swift
@MainActor public final class PushNotifications: NSObject, UNUserNotificationCenterDelegate
  public static let shared = PushNotifications()
  public func install()
  public func didRegister(deviceToken: Data)
  public func didFailToRegister(error: Error)
  public nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void,
  )
  public nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void,
  )

// ios/Sources/MNWUI/Shell/Metrics.swift
public struct ShellMetric
  public let name: String
  public let at: Double
  public let fields: [String: Any]

// ios/Sources/MNWUI/Shell/ScreenHandle.swift
@MainActor public final class ScreenHandle
  public let id: String
  public let url: String
  public let presentation: Presentation
  public internal(set) weak var viewController: UIViewController?

// ios/Sources/MNWUI/Shell/SharedStore.swift
@MainActor public final class SharedStore
  public subscript(key: String) -> Any? { get set }

// ios/Sources/MNWUI/Shell/Shell.swift
@MainActor public final class Shell: NSObject
  public nonisolated static let version = "0.1.0"
  public let configuration: ShellConfiguration
  public let store = SharedStore()
  public let rootViewController: UIViewController
  public private(set) var language: ShellLanguage?
  public init(configuration: ShellConfiguration, restoring activity: NSUserActivity? = nil)
  public func start(in window: UIWindow)
  public var stateRestorationActivity: NSUserActivity { get }
  @discardableResult public func checkForUpdates() async throws -> UpdateResult
  public var strings: ShellStrings { get }
  public func setLocale(_ tag: String?) throws
  public func open(_ url: URL)
  @discardableResult public func open(_ url: String, from screen: ScreenHandle?) async throws -> OpenResult
  public func close(_ screen: ScreenHandle, result: Any? = nil)
  public func sessionChanged(loggedIn: Bool)
  public var status: ShellStatus { get }
  public func send(_ event: NativeEvent, to screen: ScreenHandle? = nil)
  public func present(_ controller: UIViewController) async
  public func present<Value>(otherwise: Value, _ make: @escaping (Answer<Value>) -> (UIViewController, AnyObject?)) async -> Value
  public func publishFile(_ data: Data, extension ext: String) throws -> String
  public func publishFile(copying file: URL) throws -> String
  public func publishedFile(_ url: String) -> URL?
  public func setTabBadge(_ text: String?, onTab id: String) throws
extension Shell: UITabBarControllerDelegate
  public func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool
  public func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController)
@MainActor public struct ShellDebug
  public func killVisibleWebView()
  public func simulateMemoryWarning()
extension Shell
  public var debug: ShellDebug { get }

// ios/Sources/MNWUI/Shell/ShellConfiguration.swift
@MainActor public protocol SessionProvider: AnyObject
  var userID: String? { get }
  func accessToken(forceRefresh: Bool) async throws -> AccessToken
  func login(from viewController: UIViewController) async throws -> Bool
  func logout() async throws
extension SessionProvider
  public var userID: String? { get }
public struct ShellStrings
  public var errorTitle: String
  public var errorMessage: String
  public var retry: String
  public var cancel: String
  public var done: String
  public var close: String
  public init(errorTitle: String, errorMessage: String, retry: String, cancel: String, done: String, close: String)
  public static func standard(for locale: String) -> ShellStrings
@MainActor public struct NativeScreenContext
  public let screen: ScreenHandle
  public let params: [String: String]
  public let shell: Shell
public struct UpdateConfiguration
  public var url: URL
  public var publicKey: String
  public var checkInterval: Duration
  public init(url: URL, publicKey: String, checkInterval: Duration = .seconds(3600))
public struct ShellConfiguration
  public var webDirectory: URL
  public var manifest: Manifest?
  public var devServer: URL?
  public var externalBaseURL: URL?
  public var readyTimeout: Duration
  public var liveWindow = 2
  public var spareCount = 1
  public var updates: UpdateConfiguration?
  public var session: SessionProvider?
  public var showsNotificationsInForeground = true
  public var nativeScreens: [String: @MainActor (NativeScreenContext) -> UIViewController]
  public var configureModules: (@MainActor (inout NativeModuleSet) -> Void)?
  public var extensions: (@MainActor (Shell) -> [any NativeExtension])?
  public var onMetric: ((ShellMetric) -> Void)?
  public var telemetry: TelemetryConfiguration?
  public var strings: (_ locale: String) -> ShellStrings
  public var tintColor: UIColor?
  public var followsWebTheme = true
  public init(webDirectory: URL)

// ios/Sources/MNWUI/Shell/ShellStatus.swift
public struct ShellStatus
  public enum ScreenPhase: String
    case idle, loading, ready, hibernated, failed, native
  public struct Screen
    public let id: String
    public let url: String
    public let presentation: Presentation
    public let phase: ScreenPhase
    public let isVisible: Bool
  public let screens: [Screen]
  public let liveWebViews: Int
  public let spareWebViews: Int
  public let warmSpareWebViews: Int
  public let hibernatedScreens: Int
  public let bundleVersion: String
  public var visibleURL: String? { get }

// ios/Sources/MNWUI/Telemetry/OtlpExporter.swift
public final class OtlpExporter: @unchecked Sendable
  public convenience init(endpoint: URL, headers: [String: String] = [:])
  public func send(_ report: TelemetryReport) async throws

// ios/Sources/MNWUI/Telemetry/Telemetry.swift
public struct TelemetryConfiguration
  public var send: @Sendable (TelemetryReport) async throws -> Void
  public var attributes: [String: String]
  public var interval: Duration
  public var marks: Set<String>
  public var includeErrorMessages: Bool
  public init(
    send: @escaping @Sendable (TelemetryReport) async throws -> Void,
    attributes: [String: String] = [:],
    interval: Duration = .seconds(60),
    marks: Set<String> = [],
    includeErrorMessages: Bool = false,
  )
public struct UndeliverableReport: Error
  public let message: String
  public init(_ message: String)

// ios/Sources/MNWUI/Telemetry/TelemetryReport.swift
public final class TelemetryReport: Sendable
  public struct Count: Sendable
    public let name: String
    public let attributes: [String: String]
    public let value: Int
  public struct Timing: Sendable
    public let name: String
    public let attributes: [String: String]
    public let count: Int
    public let sum: Double
    public let min: Double
    public let max: Double
    public let buckets: [Int]
  public struct ScriptError: Sendable
    public let type: String
    public let route: String?
    public let stack: [String]
    public let message: String?
    public let count: Int
    public let lastAt: Double
  public static let bounds: [Double]
  public let resource: [String: String]
  public let start: Double
  public let end: Double
  public let counts: [Count]
  public let timings: [Timing]
  public let errors: [ScriptError]

// ios/Sources/MNWUI/Web/BundleUpdater.swift
public enum UpdateResult: String, Sendable
  case installed
  case upToDate
  case notEligible
  case rejected

// ios/Sources/MNWUIDevice/Device.swift
@MainActor public func deviceExtensions(_ shell: Shell) -> [any NativeExtension]

// ios/Sources/MNWUIOrganizer/Organizer.swift
@MainActor public func organizerExtensions(_ shell: Shell) -> [any NativeExtension]

// ios/Sources/MNWUIScanner/Scanner.swift
@MainActor public func scannerExtensions(_ shell: Shell) -> [any NativeExtension]
