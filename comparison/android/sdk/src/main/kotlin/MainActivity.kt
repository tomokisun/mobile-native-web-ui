package dev.mnwui.compare.sdk

import android.app.Application
import android.os.Bundle
import androidx.activity.ComponentActivity
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellConfiguration

class CompareApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Shell.prewarm(this)
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val shell = Shell(this, ShellConfiguration(webAssets = "web"))
        setContentView(shell.view)
        shell.start()
    }
}
