package com.example.mnwui.demo.uitests

import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import kotlin.concurrent.thread
import org.junit.After
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineTest : DemoTest() {
    @After
    fun reconnect() {
        device.executeShellCommand("cmd connectivity airplane-mode disable")
    }

    @Test
    fun OFF01_opensWithoutNetwork() {
        device.executeShellCommand("cmd connectivity airplane-mode enable")
        eventually("still online") { runCatching { URL("https://example.com/").openStream().close() }.isFailure }
        launch()
        openItem("トートバッグ 1")
        expect("お気に入り")
        openLab("UIキット")
        expectTitle("UIキット")
    }

    @Test
    fun OFF02_networkErrorIsNativeAndRetryRecovers() {
        launch()
        openLab("お知らせ")
        val retry = native("再試行")
        assertNotNull("the error screen must be native", retry)
        NewsServer("新しいお知らせです").use {
            retry!!.click()
            expectContaining("新しいお知らせです")
        }
        assertTrue(native("再試行", 0) == null)
    }
}

/** Answers every request on 127.0.0.1:8787 with the same text, or hangs up in the middle of it. */
class NewsServer(text: String, contentType: String = "text/plain", isCut: Boolean = false) : AutoCloseable {
    private val socket = ServerSocket(8787, 5, InetAddress.getByName("127.0.0.1"))
    private val serving: Thread

    init {
        val body = text.toByteArray()
        val head = "HTTP/1.1 200 OK\r\nContent-Type: $contentType; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\n" +
            "Content-Length: ${if (isCut) body.size * 2 else body.size}\r\nConnection: close\r\n\r\n"
        serving = thread(isDaemon = true) {
            runCatching {
                while (true) socket.accept().use { client ->
                    client.getInputStream().read(ByteArray(65536))
                    client.getOutputStream().write(head.toByteArray() + body)
                }
            }
        }
    }

    /** The port stays taken until the thread has let go of it, and the next server may want it at once. */
    override fun close() {
        socket.close()
        serving.join(5_000)
    }
}
