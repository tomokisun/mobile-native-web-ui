package dev.mnwui.contract

import org.json.JSONArray
import org.json.JSONObject

/** Marks what the modules of the SDK share with each other. Apps cannot use it, and it changes without notice. */
@RequiresOptIn("This belongs to the inside of the SDK.")
@Retention(AnnotationRetention.BINARY)
@Target(AnnotationTarget.CLASS, AnnotationTarget.CONSTRUCTOR, AnnotationTarget.FUNCTION, AnnotationTarget.PROPERTY)
annotation class InternalMnwuiApi

/** A failure that crosses the bridge with a machine-readable code. */
class BridgeException(val code: String, override val message: String) : Exception(message)

/** One entry on a native stack, drawn by the web or natively. */
interface ScreenHandle {
    val id: String
    val url: String
}

/** Sends a native → web call and returns the result object (empty when there is none). */
@InternalMnwuiApi
interface WebCaller {
    suspend fun call(module: String, method: String, params: JSONObject): JSONObject
}

/**
 * A module an app or a library adds to the bridge. Write its TypeScript contract, let `mnwui-codegen`
 * turn it into an interface, and list an implementation in `ShellConfiguration.extensions`. The
 * interface already contains everything below.
 */
interface NativeExtension {
    /** `scanner` in `native.scanner.scan()`. */
    val extensionName: String

    /** Capability version of every method. */
    val extensionVersions: Map<String, Int>
    suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle): JSONObject?
}

/** Field access shared by the generated types. */
object JsonField {
    private fun invalid(key: String): Nothing = throw BridgeException("bad_params", "missing or invalid field: $key")

    private fun present(json: JSONObject, key: String): Any? = json.opt(key).takeUnless { it == null || it == JSONObject.NULL }

    fun string(value: Any): String = value as? String ?: invalid("string")
    fun double(value: Any): Double = (value as? Number)?.toDouble() ?: invalid("number")
    fun int(value: Any): Int = (value as? Number)?.toInt() ?: invalid("integer")
    fun boolean(value: Any): Boolean = value as? Boolean ?: invalid("boolean")
    fun record(value: Any): JSONObject = value as? JSONObject ?: invalid("object")

    fun json(json: JSONObject, key: String): Any? = present(json, key)

    fun <T> readOrNull(json: JSONObject, key: String, reader: (Any) -> T): T? = present(json, key)?.let {
        try {
            reader(it)
        } catch (error: BridgeException) {
            throw BridgeException(error.code, "$key: ${error.message}")
        }
    }

    fun <T : Any> read(json: JSONObject, key: String, reader: (Any) -> T): T = readOrNull(json, key, reader) ?: invalid(key)

    fun <T> listOrNull(json: JSONObject, key: String, reader: (Any) -> T): List<T>? = readOrNull(json, key) { value ->
        val array = value as? JSONArray ?: invalid(key)
        List(array.length()) { reader(array.get(it)) }
    }

    fun <T> list(json: JSONObject, key: String, reader: (Any) -> T): List<T> = listOrNull(json, key, reader) ?: invalid(key)
}
