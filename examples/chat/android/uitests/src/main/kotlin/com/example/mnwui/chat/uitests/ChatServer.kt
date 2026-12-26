package com.example.mnwui.chat.uitests

import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/** The `/test/` side of the server in `../server`. */
object ChatServer {
    fun say(text: String, room: String, count: Int = 1, everyMs: Int = 0) {
        call("say", JSONObject(mapOf("roomId" to room, "sender" to "伊藤", "text" to text, "count" to count, "everyMs" to everyMs)))
    }

    fun setOnline(online: Boolean) {
        call("network", JSONObject(mapOf("online" to online)))
    }

    private val state get() = JSONObject(call("state"))
    val requests get() = state.getJSONArray("requests").let { list -> List(list.length(), list::getString) }
    val sockets get() = state.getInt("sockets")
    private fun room(id: String) = state.getJSONArray("rooms").let { rooms -> List(rooms.length(), rooms::getJSONObject).first { it.getString("id") == id } }
    fun lastText(room: String): String = room(room).getJSONObject("last").optString("text")
    fun lastIsPicture(room: String) = room(room).getJSONObject("last").has("picture")
    fun unread(room: String) = room(room).getInt("unread")

    private fun call(path: String, body: JSONObject? = null): String {
        val connection = URL("http://127.0.0.1:8791/test/$path").openConnection() as HttpURLConnection
        connection.connectTimeout = 5_000
        connection.readTimeout = 10_000
        if (body != null) {
            connection.doOutput = true
            connection.outputStream.use { it.write(body.toString().toByteArray()) }
        }
        return connection.inputStream.bufferedReader().use { it.readText() }
    }
}
