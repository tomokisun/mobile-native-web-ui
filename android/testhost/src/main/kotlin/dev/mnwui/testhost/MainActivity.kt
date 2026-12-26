package dev.mnwui.testhost

import android.app.Activity
import android.os.Bundle
import android.widget.TextView
import androidx.activity.ComponentActivity
import dev.mnwui.contract.AccessToken
import dev.mnwui.fcm.FcmPush
import dev.mnwui.shell.NativeScreenContext
import dev.mnwui.shell.SessionProvider
import dev.mnwui.shell.Shell
import dev.mnwui.shell.ShellConfiguration
import dev.mnwui.shell.ShellMetric
import dev.mnwui.telemetry.TelemetryConfiguration
import dev.mnwui.telemetry.TelemetryReport
import java.util.concurrent.CopyOnWriteArrayList

class MainActivity : ComponentActivity() {
    lateinit var shell: Shell
        private set
    var about: NativeScreenContext? = null
        private set
    var token: suspend () -> AccessToken = { AccessToken() }
    val metrics = mutableListOf<ShellMetric>()
    val reports = CopyOnWriteArrayList<TelemetryReport>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        shell = Shell(
            this,
            ShellConfiguration(
                devServer = intent.getStringExtra("devServer"),
                push = FcmPush(),
                nativeScreens = mapOf("about" to { context ->
                    about = context
                    TextView(context.shell.activity).apply { text = "native about" }
                }),
                session = object : SessionProvider {
                    override suspend fun accessToken(forceRefresh: Boolean) = token()
                    override suspend fun login(activity: Activity) = true
                    override suspend fun logout() = Unit
                },
                onMetric = { metrics += it },
                telemetry = TelemetryConfiguration(send = { reports += it }),
            ),
        )
        setContentView(shell.view)
        shell.start()
    }
}
