package dev.mnwui.shell

import android.content.Context
import dev.mnwui.contract.Manifest
import dev.mnwui.core.BundleUpdater
import dev.mnwui.core.UpdateException
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URI

/** The bundle of this process. It is picked once, so a recreated activity never runs another version. */
internal class BundleUpdates private constructor(val updater: BundleUpdater) {
    /** Null while the bundle inside the app runs. */
    val directory: File? = updater.launch()

    /** `SystemClock.elapsedRealtime()` of the last check. */
    var checkedAt: Long? = null

    companion object {
        private const val TIMEOUT_MS = 30_000
        private val launched = HashMap<String, BundleUpdates>()

        fun of(context: Context, webAssets: String, configuration: UpdateConfiguration): BundleUpdates = launched.getOrPut(configuration.url) {
            val app = context.applicationContext
            BundleUpdates(
                BundleUpdater(
                    // Not backed up: another device picks its own bundle.
                    directory = File(app.noBackupFilesDir, "mnwui"),
                    publicKey = configuration.publicKey,
                    shellVersion = Shell.VERSION,
                    embeddedBuiltAt = readManifest(app, webAssets).builtAt ?: 0.0,
                    embedded = { path -> runCatching { app.assets.open("$webAssets/$path").use { it.readBytes() } }.getOrNull() },
                    fetch = { path -> download(if (path == BundleUpdater.FEED) configuration.url else URI(configuration.url).resolve(path).toString()) },
                ),
            )
        }

        private fun download(url: String): ByteArray {
            val connection = URI(url).toURL().openConnection() as HttpURLConnection
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            if (connection.responseCode != HttpURLConnection.HTTP_OK) {
                connection.disconnect()
                throw UpdateException("http_${connection.responseCode}", "${connection.responseCode} $url")
            }
            // Read to the end and not disconnected, the connection serves the next file too.
            return connection.inputStream.use { it.readBytes() }
        }
    }
}

internal fun readManifest(context: Context, webAssets: String): Manifest =
    Manifest.fromJson(JSONObject(context.assets.open("$webAssets/mnwui.json").bufferedReader().use { it.readText() }))

internal fun readManifest(directory: File): Manifest = Manifest.fromJson(JSONObject(File(directory, "mnwui.json").readText()))
