package dev.mnwui.blindtest

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import dev.mnwui.shell.Shell

/** Draws the same app twice: `--es variant native` with Compose, anything else with the shell and React. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent.getStringExtra("variant") == "native") {
            enableEdgeToEdge()
            setContent { NativeApp() }
        } else {
            val shell = Shell(this)
            setContentView(shell.view)
            shell.start()
        }
    }
}
