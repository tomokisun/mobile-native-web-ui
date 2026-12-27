package dev.mnwui.core

import dev.mnwui.contract.InternalMnwuiApi
import dev.mnwui.contract.NativeEvent
import dev.mnwui.contract.QueryChangedPayload
import dev.mnwui.contract.QueryEntry
import dev.mnwui.contract.QueryInvalidateParams
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.StoreSetParams
import org.json.JSONObject

/** App-wide state and the query cache shared by all WebViews. The shell holds the truth. Main thread only. */
class SharedStore @InternalMnwuiApi constructor() {
    private val values = LinkedHashMap<String, Any>()
    private val queries = object : LinkedHashMap<String, QueryEntry>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, QueryEntry>) = size > MAX_QUERIES
    }

    /** Sends an event to every live screen except the one that caused it. */
    @InternalMnwuiApi
    var broadcast: (NativeEvent, ScreenHandle?) -> Unit = { _, _ -> }

    operator fun get(key: String): Any? = values[key]
    operator fun set(key: String, value: Any?): Unit = set(key, value, null)

    @InternalMnwuiApi
    fun set(key: String, value: Any?, origin: ScreenHandle?) {
        val stored = value.takeUnless { it == JSONObject.NULL }
        if (stored == null) values.remove(key) else values[key] = stored
        broadcast(NativeEvent.StoreChanged(StoreSetParams(key, stored)), origin)
    }

    @InternalMnwuiApi
    fun snapshot(): JSONObject = JSONObject().also { json -> values.forEach { (key, value) -> json.put(key, value) } }

    @InternalMnwuiApi
    fun query(hash: String): QueryEntry? = queries[hash]

    /** False when it already has newer data. */
    @InternalMnwuiApi
    fun setQuery(entry: QueryEntry, origin: ScreenHandle?): Boolean {
        val known = queries[entry.hash]
        if (known != null && known.updatedAt > entry.updatedAt) return false
        queries[entry.hash] = entry
        broadcast(NativeEvent.StoreQueryChanged(QueryChangedPayload(entry.hash, entry.updatedAt)), origin)
        return true
    }

    @InternalMnwuiApi
    fun invalidateQueries(keyPrefix: String, origin: ScreenHandle?) {
        queries.keys.removeAll { matches(it, keyPrefix) }
        broadcast(NativeEvent.StoreQueriesInvalidated(QueryInvalidateParams(keyPrefix)), origin)
    }

    @InternalMnwuiApi
    fun clearQueries(): Unit = queries.clear()

    internal companion object {
        private const val MAX_QUERIES = 256

        /** [keyPrefix] is a JSON array; it matches every key that starts with the same elements. */
        fun matches(hash: String, keyPrefix: String): Boolean {
            val open = keyPrefix.dropLast(1)
            return open == "[" || hash == keyPrefix || hash.startsWith("$open,")
        }
    }
}
