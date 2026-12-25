package com.example.mnwui.demo

import android.os.Handler
import android.os.Looper
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Lets the UI tests read shell state and trigger failures: `GET http://127.0.0.1:8788/<command>`.
 * Started only when the launch intent asks for it, and reachable only from the device itself.
 */
class DebugServer(private val answer: (command: String) -> String?) {
    private val main = Handler(Looper.getMainLooper())

    fun start() = thread(isDaemon = true, name = "demo-debug-server") {
        ServerSocket(8788, 5, InetAddress.getByName("127.0.0.1")).use { server ->
            while (true) runCatching {
                server.accept().use { client ->
                    val command = client.getInputStream().bufferedReader().readLine().split(" ")[1].removePrefix("/")
                    val result = CompletableFuture<String?>()
                    main.post { result.complete(answer(command)) }
                    val body = result.get(5, TimeUnit.SECONDS)
                    val bytes = (body ?: "unknown command").toByteArray()
                    val head = "HTTP/1.1 ${if (body == null) "404 Not Found" else "200 OK"}\r\n" +
                        "Content-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
                    client.getOutputStream().write(head.toByteArray() + bytes)
                }
            }
        }
    }
}
