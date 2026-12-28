// The public API of the Gradle module :mnwui. Written by `npm run api`; do not edit.

// android/mnwui/src/main/kotlin/dev/mnwui/modules/ShellDevice.kt
class MnwuiFileProvider : FileProvider()

// android/mnwui/src/main/kotlin/dev/mnwui/push/PushNotifications.kt
object PushNotifications
  fun receive(context: Context, notification: NotificationPayload, channelId: String? = null, count: Int? = null)

// android/mnwui/src/main/kotlin/dev/mnwui/push/PushProvider.kt
interface PushProvider
  suspend fun register(context: Context): PushRegistration
  fun openedBy(intent: Intent): NotificationPayload?

// android/mnwui/src/main/kotlin/dev/mnwui/shell/Metrics.kt
class ShellMetric(val name: String, val at: Double, val fields: Map<String, Any?>)

// android/mnwui/src/main/kotlin/dev/mnwui/shell/Shell.kt
class Shell(val activity: ComponentActivity, val configuration: ShellConfiguration = ShellConfiguration())
  companion object
    const val VERSION = "0.1.0"
    fun prewarm(context: Context)
  val store: SharedStore
  val view = FrameLayout(activity)
  val language: ShellLanguage?
  val context: Context
  fun start()
  suspend fun checkForUpdates(): UpdateResult
  fun setLocale(tag: String?)
  fun open(url: Uri)
  suspend fun open(url: String, from: ScreenHandle?): OpenResult
  fun close(screen: ScreenHandle, result: Any? = null)
  fun sessionChanged(loggedIn: Boolean)
  val status: ShellStatus
  val debug: ShellDebug?
  fun send(event: NativeEvent, to: ScreenHandle? = null)
  fun keepAwake(screen: ScreenHandle, enabled: Boolean)
  suspend fun <I, O> launch(contract: ActivityResultContract<I, O>, input: I): O
  fun newFile(extension: String): File
  fun urlOf(file: File): String
  fun fileOf(url: String): File?
  fun setTabBadge(id: String, text: String?)
class ShellDebug
  fun killVisibleWebView()
  fun simulateMemoryWarning(): Unit
  fun splitTabs(ids: Set<String>)

// android/mnwui/src/main/kotlin/dev/mnwui/shell/ShellConfiguration.kt
interface SessionProvider
  val userId: String?
  suspend fun accessToken(forceRefresh: Boolean): AccessToken
  suspend fun login(activity: Activity): Boolean
  suspend fun logout()
class NativeScreenContext
  val screen: ScreenHandle
  val params: Map<String, String>
  val shell: Shell
class UpdateConfiguration(val url: String, val publicKey: String, val checkInterval: Duration = 1.hours)
class ShellConfiguration(
  val webAssets: String = "web",
  val manifest: Manifest? = null,
  val devServer: String? = null,
  val externalBaseUrl: String? = null,
  val readyTimeout: Duration = 150.milliseconds,
  val liveWindow: Int = 2,
  val spareCount: Int = 1,
  val updates: UpdateConfiguration? = null,
  val session: SessionProvider? = null,
  val push: PushProvider? = null,
  val showsNotificationsInForeground: Boolean = true,
  val followsWebTheme: Boolean = true,
  val nativeScreens: Map<String, (NativeScreenContext) -> View> = emptyMap(),
  val configureModules: (NativeModuleSet) -> Unit = {},
  val extensions: (Shell) -> List<NativeExtension> = { emptyList() },
  val onMetric: ((ShellMetric) -> Unit)? = null,
  val telemetry: TelemetryConfiguration? = null,
)

// android/mnwui/src/main/kotlin/dev/mnwui/shell/ShellStatus.kt
enum class ScreenPhase
  Idle
  Loading
  Ready
  Hibernated
  Failed
  Native
data class ShellStatus(
  val screens: List<Screen>,
  val liveWebViews: Int,
  val spareWebViews: Int,
  val warmSpareWebViews: Int,
  val hibernatedScreens: Int,
  val bundleVersion: String,
)
  data class Screen(val id: String, val url: String, val presentation: Presentation, val phase: ScreenPhase, val isVisible: Boolean)
  val visibleUrl: String?
