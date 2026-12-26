package dev.mnwui.shell

import android.content.Context
import android.os.Build
import android.util.Log
import dev.mnwui.telemetry.Telemetry
import dev.mnwui.telemetry.TelemetryConfiguration
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

internal fun startTelemetry(context: Context, configuration: TelemetryConfiguration, bundleVersion: String): Telemetry {
    val resource = mapOf(
        "service.name" to context.packageName,
        "service.version" to (context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "0"),
        "os.name" to "Android",
        "os.version" to Build.VERSION.RELEASE,
        "mnwui.bundle.version" to bundleVersion,
        "mnwui.shell.version" to Shell.VERSION,
    )
    // Outlives the activity, whose last report is still on its way when it is destroyed.
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    return Telemetry(configuration, resource, scope, Metrics::now) { Log.w("MNWUI", it) }
}
