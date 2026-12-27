// The public API of the Gradle module :contract. Written by `npm run api`; do not edit.

// android/contract/src/main/kotlin/dev/mnwui/contract/Support.kt
class BridgeException(val code: String, override val message: String) : Exception(message)
interface ScreenHandle
  val id: String
  val url: String
interface WebCaller
  suspend fun call(module: String, method: String, params: JSONObject): JSONObject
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
class UpdateException(val reason: String, message: String) : IOException(message)
fun updateFailure(error: Throwable): String
class BundleUpdater(
  directory: File,
  publicKey: String,
  shellVersion: String,
  embeddedBuiltAt: Double,
  embedded: (path: String) -> ByteArray?,
  fetch: suspend (path: String) -> ByteArray,
)
  companion object
    const val FEED = "release.json"
    const val MAX_ATTEMPTS = 2
    fun compareVersions(a: String, b: String): Int
  fun launch(): File?
  fun takeReverted(): Boolean
  fun setWaiting(waiting: Boolean): Unit
  fun confirm(): Unit
  suspend fun check(): UpdateResult

// android/contract/src/main/kotlin/dev/mnwui/core/ByteRange.kt
fun partOf(range: String, length: Long): LongRange?

// android/contract/src/main/kotlin/dev/mnwui/core/ExtensionSet.kt
class ExtensionSet(extensions: List<NativeExtension>)
  val capabilities: Map<String, Int>
  suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle, otherwise: suspend () -> JSONObject?): JSONObject?

// android/contract/src/main/kotlin/dev/mnwui/core/Languages.kt
object Languages
  fun directionOf(tag: String): TextDirection
  fun pick(locales: List<String>, preferred: List<String>, chosen: String?, clock: String?): ShellLanguage?
  fun bestMatch(locales: List<String>, tag: String): String?
fun Manifest.translated(tag: String?): Manifest

// android/contract/src/main/kotlin/dev/mnwui/core/OfflineStore.kt
class OfflineStore(directory: File)
  val queries = SavedQueries(File(directory, "queries"))
  val outbox = Outbox(File(directory, "outbox"))
  fun open(user: String?, bundleVersion: String)
  fun sessionChanged(user: String?)
class SavedQueries(directory: File)
  fun read(hash: String): QueryEntry?
  fun write(entry: QueryEntry)
  fun invalidate(keyPrefix: String)
  fun clear()
class Outbox(directory: File, now: () -> Long = { System.nanoTime() / 1_000_000 })
  val writes: List<PendingWrite>
  fun add(write: PendingWrite)
  fun take(by: Any): NextWrite
  fun finish(result: WriteOutcomeParams, by: Any)
  fun retry(id: String): Unit
  fun remove(id: String)
  fun release(by: Any): Boolean
  fun clear()

// android/contract/src/main/kotlin/dev/mnwui/core/RouteTable.kt
class RouteMatch(val route: ManifestRoute, val params: Map<String, String>)
class RouteTable(routes: List<ManifestRoute>)
  fun match(url: String): RouteMatch?
  companion object
    fun pathOf(url: String): String

// android/contract/src/main/kotlin/dev/mnwui/core/SharedStore.kt
class SharedStore
  var broadcast: (NativeEvent, ScreenHandle?) -> Unit
  operator fun get(key: String): Any?
  operator fun set(key: String, value: Any?): Unit
  fun set(key: String, value: Any?, origin: ScreenHandle?)
  fun snapshot(): JSONObject
  fun query(hash: String): QueryEntry?
  fun setQuery(entry: QueryEntry, origin: ScreenHandle?): Boolean
  fun invalidateQueries(keyPrefix: String, origin: ScreenHandle?)
  fun clearQueries(): Unit

// android/contract/src/main/kotlin/dev/mnwui/telemetry/OtlpExporter.kt
class OtlpExporter(endpoint: String, headers: Map<String, String> = emptyMap())
  suspend fun send(report: TelemetryReport): Unit

// android/contract/src/main/kotlin/dev/mnwui/telemetry/Telemetry.kt
class TelemetryConfiguration(
  val send: suspend (TelemetryReport) -> Unit,
  val attributes: Map<String, String> = emptyMap(),
  val intervalMs: Long = 60_000,
  val marks: Set<String> = emptySet(),
  val includeErrorMessages: Boolean = false,
)
class UndeliverableReportException(message: String) : Exception(message)
class Telemetry(
  configuration: TelemetryConfiguration,
  resource: Map<String, String>,
  scope: CoroutineScope,
  now: () -> Double,
  warn: (String) -> Unit,
)
  fun record(name: String, at: Double, fields: Map<String, Any?>)
  fun flush()

// android/contract/src/main/kotlin/dev/mnwui/telemetry/TelemetryCollector.kt
class TelemetryCollector(marks: Set<String>, includeErrorMessages: Boolean, start: Double)
  val isEmpty: Boolean
  fun record(name: String, at: Double, fields: Map<String, Any?>)
  fun take(resource: Map<String, String>, now: Double): TelemetryReport?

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
