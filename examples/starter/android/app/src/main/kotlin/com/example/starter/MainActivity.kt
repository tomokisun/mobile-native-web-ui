package com.example.starter

import android.app.Application
import android.os.Bundle
import android.widget.TextView
import androidx.activity.ComponentActivity
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellConfiguration

class StarterApplication : Application() {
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
                webAssets = "web",
                devServer = BuildConfig.DEV_SERVER,
                session = Session(this),
                nativeScreens = mapOf("about" to { TextView(this).apply { text = "バージョン 1.0.0" } }),
            ),
        )
        setContentView(shell.view)
        shell.start()
        if (savedInstanceState == null) intent.data?.let(shell::open)
        addOnNewIntentListener { it.data?.let(shell::open) }
    }
}
