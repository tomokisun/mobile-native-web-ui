// The public API of the Gradle module :contract. Written by `npm run api`; do not edit.

// android/contract/src/main/kotlin/dev/mnwui/contract/Support.kt
@RequiresOptIn("This belongs to the inside of the SDK.") @Retention(AnnotationRetention.BINARY) @Target(AnnotationTarget.CLASS, AnnotationTarget.CONSTRUCTOR, AnnotationTarget.FUNCTION, AnnotationTarget.PROPERTY) annotation class InternalMnwuiApi
class BridgeException(val code: String, override val message: String) : Exception(message)
interface ScreenHandle
  val id: String
  val url: String
interface NativeExtension
  val extensionName: String
  val extensionVersions: Map<String, Int>
  suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle): JSONObject?
object JsonField
  fun string(value: Any): String
  fun double(value: Any): Double
  fun int(value: Any): Int
  fun boolean(value: Any): Boolean
  fun record(value: Any): JSONObject
  fun json(json: JSONObject, key: String): Any?
  fun <T> readOrNull(json: JSONObject, key: String, reader: (Any) -> T): T?
  fun <T : Any> read(json: JSONObject, key: String, reader: (Any) -> T): T
  fun <T> listOrNull(json: JSONObject, key: String, reader: (Any) -> T): List<T>?
  fun <T> list(json: JSONObject, key: String, reader: (Any) -> T): List<T>

// android/contract/src/main/kotlin/dev/mnwui/core/BundleUpdater.kt
enum class UpdateResult
  Installed
  UpToDate
  NotEligible
  Rejected

// android/contract/src/main/kotlin/dev/mnwui/core/SharedStore.kt
class SharedStore
  operator fun get(key: String): Any?
  operator fun set(key: String, value: Any?): Unit

// android/contract/src/main/kotlin/dev/mnwui/telemetry/OtlpExporter.kt
class OtlpExporter(endpoint: String, headers: Map<String, String> = emptyMap())
  suspend fun send(report: TelemetryReport): Unit

// android/contract/src/main/kotlin/dev/mnwui/telemetry/Telemetry.kt
class TelemetryConfiguration(
  val send: suspend (TelemetryReport) -> Unit,
  val attributes: Map<String, String> = emptyMap(),
  val interval: Duration = 1.minutes,
  val marks: Set<String> = emptySet(),
  val includeErrorMessages: Boolean = false,
)
class UndeliverableReportException(message: String) : Exception(message)

// android/contract/src/main/kotlin/dev/mnwui/telemetry/TelemetryReport.kt
class TelemetryReport(
  val resource: Map<String, String>,
  val start: Double,
  val end: Double,
  val counts: List<Count>,
  val timings: List<Timing>,
  val errors: List<ScriptError>,
)
  class Count(val name: String, val attributes: Map<String, String>, val value: Int)
  class Timing(
    val name: String,
    val attributes: Map<String, String>,
    val count: Int,
    val sum: Double,
    val min: Double,
    val max: Double,
    val buckets: List<Int>,
  )
  class ScriptError(val type: String, val route: String?, val stack: List<String>, val message: String?, val count: Int, val lastAt: Double)
  companion object
    val BOUNDS = listOf(10, 20, 35, 50, 75, 100, 150, 200, 300, 500, 750, 1_000, 2_000, 5_000, 10_000)
