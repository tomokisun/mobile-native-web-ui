package com.example.mnwui.chat

import android.app.Application
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import dev.mnwui.device.deviceExtensions
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellConfiguration

class ChatApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Shell.prewarm(this)
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val shell = Shell(
            this,
            ShellConfiguration(
                extensions = ::deviceExtensions,
                onMetric = { if (BuildConfig.DEBUG) Log.i("Chat", "${it.name} ${it.fields}") },
            ),
        )
        setContentView(shell.view)
        shell.start()
    }
}
