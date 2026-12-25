package com.example.mnwui.demo.uitests

import java.net.Socket

/** Sends an emulator console command through the relay the CI script runs on the host. */
object HostCommands {
    fun run(command: String) {
        Socket("10.0.2.2", 8789).use { socket ->
            socket.getOutputStream().write("$command\n".toByteArray())
            socket.getInputStream().bufferedReader().readLine()
        }
    }
}
