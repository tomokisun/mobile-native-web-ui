package dev.mnwui.bench

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellConfiguration
import dev.mnwui.shell.ShellMetric
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val createdAt = System.currentTimeMillis().toDouble()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val events = mutableListOf<ShellMetric>()
        val shell = Shell(this, ShellConfiguration(webAssets = if (intent.getStringExtra("mnwuiBench") == "demo") "demo" else "web", onMetric = { events += it }))
        setContentView(shell.view)
        shell.start()
        val bench = Bench(this, shell, events, createdAt)
        lifecycleScope.launch { bench.run() }
    }
}
