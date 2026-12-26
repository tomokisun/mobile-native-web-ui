package dev.mnwui.core

import dev.mnwui.contract.NativeEvent
import dev.mnwui.contract.QueryChangedPayload
import dev.mnwui.contract.QueryEntry
import dev.mnwui.contract.QueryInvalidateParams
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.StoreSetParams
import org.json.JSONObject

/** App-wide state and the query cache shared by all WebViews. The shell holds the truth. Main thread only. */
class SharedStore {
    private val values = LinkedHashMap<String, Any>()
    private val queries = object : LinkedHashMap<String, QueryEntry>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, QueryEntry>) = size > MAX_QUERIES
    }

    /** Sends an event to every live screen except the one that caused it. */
    var broadcast: (NativeEvent, ScreenHandle?) -> Unit = { _, _ -> }

    operator fun get(key: String): Any? = values[key]
    operator fun set(key: String, value: Any?): Unit = set(key, value, null)

    fun set(key: String, value: Any?, origin: ScreenHandle?) {
        val stored = value.takeUnless { it == JSONObject.NULL }
        if (stored == null) values.remove(key) else values[key] = stored
        broadcast(NativeEvent.StoreChanged(StoreSetParams(key, stored)), origin)
    }

    fun snapshot(): JSONObject = JSONObject().also { json -> values.forEach { (key, value) -> json.put(key, value) } }

    fun query(hash: String): QueryEntry? = queries[hash]

    fun setQuery(entry: QueryEntry, origin: ScreenHandle?) {
        val known = queries[entry.hash]
        if (known != null && known.updatedAt > entry.updatedAt) return
        queries[entry.hash] = entry
        broadcast(NativeEvent.StoreQueryChanged(QueryChangedPayload(entry.hash, entry.updatedAt)), origin)
    }

    /** [keyPrefix] is a JSON array; it matches every key that starts with the same elements. */
    fun invalidateQueries(keyPrefix: String, origin: ScreenHandle?) {
        val open = keyPrefix.dropLast(1)
        queries.keys.removeAll { open == "[" || it == keyPrefix || it.startsWith("$open,") }
        broadcast(NativeEvent.StoreQueriesInvalidated(QueryInvalidateParams(keyPrefix)), origin)
    }

    fun clearQueries(): Unit = queries.clear()

    private companion object {
        const val MAX_QUERIES = 256
    }
}
