package dev.mnwui.testhost

import android.os.Bundle
import android.widget.TextView
import androidx.activity.ComponentActivity
import dev.mnwui.shell.NativeScreenContext
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellConfiguration
import dev.mnwui.shell.ShellMetric

class MainActivity : ComponentActivity() {
    lateinit var shell: Shell
        private set
    var about: NativeScreenContext? = null
        private set
    val metrics = mutableListOf<ShellMetric>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        shell = Shell(
            this,
            ShellConfiguration(
                nativeScreens = mapOf("about" to { context ->
                    about = context
                    TextView(context.shell.activity).apply { text = "native about" }
                }),
                onMetric = { metrics += it },
            ),
        )
        setContentView(shell.view)
        shell.start()
    }
}
