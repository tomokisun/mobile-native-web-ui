package dev.mnwui.testhost

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import dev.mnwui.contract.AccessToken
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.device.deviceExtensions
import dev.mnwui.fcm.FcmPush
import dev.mnwui.organizer.organizerExtensions
import dev.mnwui.scanner.scannerExtensions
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
                extensions = { listOf(Probe(it)) + deviceExtensions(it) + scannerExtensions(it) + organizerExtensions(it) },
                onMetric = { metrics += it },
                telemetry = TelemetryConfiguration(send = { reports += it }),
            ),
        )
        setContentView(shell.view)
        shell.start()
    }
}

/** What an app writes for the contract in integration/web/src/native.ts. */
class Probe(private val shell: Shell) : ProbeModule {
    override suspend fun tick(params: TickParams, screen: ScreenHandle): Tick {
        for (index in 1..params.times) shell.send(ProbeEvents.tick(Tick(index, screen.url)), screen)
        return Tick(params.times, screen.url)
    }

    override suspend fun note(params: NoteParams, screen: ScreenHandle): Note {
        val file = shell.newFile("txt")
        file.writeText(params.name)
        val url = shell.urlOf(file)
        return Note(url, shell.fileOf(url)?.readText() ?: throw BridgeException("missing", url))
    }

    override suspend fun ask(screen: ScreenHandle): Note {
        val result = shell.launch(ActivityResultContracts.StartActivityForResult(), Intent(ACTION_ASK))
        return Note("", result.data?.getStringExtra("text") ?: "closed")
    }

    override suspend fun fail(screen: ScreenHandle) = throw BridgeException("probe_failed", "as asked")

    companion object {
        const val ACTION_ASK = "dev.mnwui.testhost.ASK"
    }
}
