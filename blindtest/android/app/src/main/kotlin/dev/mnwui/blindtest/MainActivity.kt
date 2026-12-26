package dev.mnwui.blindtest

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.mnwui.shell.Shell

/** Draws the same app twice: `--es variant native` with Compose, anything else with the shell and React. `--es screen` opens a screen over the first one. */
class MainActivity : ComponentActivity() {
    private var shell: Shell? = null
    private var screen by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent.getStringExtra("variant") == "native") {
            enableEdgeToEdge()
            setContent { NativeApp(screen) }
        } else {
            val shell = Shell(this)
            setContentView(shell.view)
            shell.start()
            this.shell = shell
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val name = intent.getStringExtra("screen") ?: return
        shell?.open(Uri.parse("app://$name")) ?: run { screen = name }
    }
}
