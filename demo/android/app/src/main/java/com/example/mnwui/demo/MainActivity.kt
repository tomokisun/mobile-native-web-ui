package com.example.mnwui.demo

import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.util.Log
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellConfiguration
import dev.mnwui.shell.UpdateConfiguration
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds

class MainActivity : ComponentActivity() {
    private lateinit var shell: Shell

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        shell = Shell(
            this,
            ShellConfiguration(
                readyTimeout = readyTimeoutFor(intent),
                updates = updatesFor(intent),
                session = DemoSession(this),
                onMetric = { if (BuildConfig.DEBUG) Log.i("MNWUI", "${it.name} ${it.fields}") },
                nativeScreens = mapOf("demoNative" to { context ->
                    TextView(context.shell.activity).apply {
                        text = "ネイティブで描いた画面"
                        gravity = Gravity.CENTER
                    }
                }),
            ),
        )
        setContentView(shell.view)
        shell.start()
        if (BuildConfig.DEBUG && intent.getBooleanExtra("demoDebugServer", false)) {
            DebugServer.start(lifecycleScope, DebugCommands(shell)::run)
        }
        if (savedInstanceState == null) intent.data?.let(shell::open)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.data?.let(shell::open)
    }

    private fun readyTimeoutFor(intent: Intent): Duration {
        val standard = ShellConfiguration().readyTimeout
        return if (BuildConfig.DEBUG) intent.getStringExtra("demoReadyTimeout")?.toLong()?.milliseconds ?: standard else standard
    }

    private fun updatesFor(intent: Intent): UpdateConfiguration? {
        if (!BuildConfig.DEBUG) return null
        val url = intent.getStringExtra("demoUpdateURL") ?: return null
        val key = intent.getStringExtra("demoUpdateKey") ?: return null
        return UpdateConfiguration(url = url, publicKey = key)
    }
}
