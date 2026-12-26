package dev.mnwui.device

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.MimeTypeMap
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.NativeExtension
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.shell.Shell
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.InputStream

/** Clipboard, files and display: `ShellConfiguration(extensions = ::deviceExtensions)`. */
fun deviceExtensions(shell: Shell): List<NativeExtension> = listOf(ShellClipboard(shell), ShellFiles(shell), ShellDisplay(shell))

private class ShellClipboard(shell: Shell) : ClipboardModule {
    private val activity = shell.activity
    private val clipboard = activity.getSystemService(ClipboardManager::class.java)

    override suspend fun read(screen: ScreenHandle) =
        ClipboardText(clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(activity)?.toString()?.ifEmpty { null })

    override suspend fun write(params: ClipboardText, screen: ScreenHandle) =
        clipboard.setPrimaryClip(ClipData.newPlainText(null, params.text.orEmpty()))
}

private class ShellFiles(private val shell: Shell) : FilesModule {
    private val activity get() = shell.activity

    override suspend fun pick(params: PickFilesParams, screen: ScreenHandle): PickFilesResult {
        val types = params.types.orEmpty().ifEmpty { listOf("*/*") }.toTypedArray()
        val picked = orUnavailable {
            if (params.multiple == true) shell.launch(ActivityResultContracts.OpenMultipleDocuments(), types)
            else listOfNotNull(shell.launch(ActivityResultContracts.OpenDocument(), types))
        }
        return withContext(Dispatchers.IO) { PickFilesResult(picked.map(::publish)) }
    }

    private fun publish(uri: Uri): PickedFile {
        val resolver = activity.contentResolver
        val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
            ?: uri.lastPathSegment ?: "file"
        val extension = name.substringAfterLast('.', "").filter(Char::isLetterOrDigit)
        val type = resolver.getType(uri) ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension.lowercase()) ?: DEFAULT_TYPE
        val file = shell.newFile(extension.ifEmpty { MimeTypeMap.getSingleton().getExtensionFromMimeType(type) ?: "bin" })
        val input = resolver.openInputStream(uri) ?: throw BridgeException("unavailable", "cannot read $name")
        input.use { from -> file.outputStream().use { from.copyTo(it) } }
        return PickedFile(shell.urlOf(file), name, type, file.length().toDouble())
    }

    override suspend fun save(params: FileSource, screen: ScreenHandle): FileResult {
        // Asked first, so a mistake shows before the user has chosen a place.
        val name = nameOf(params)
        open(params).close()
        val uri = orUnavailable { shell.launch(ActivityResultContracts.CreateDocument(params.type), name) } ?: return FileResult(false)
        withContext(Dispatchers.IO) {
            val output = activity.contentResolver.openOutputStream(uri, "wt") ?: throw BridgeException("unavailable", "cannot write $name")
            open(params).use { from -> output.use { from.copyTo(it) } }
        }
        return FileResult(true)
    }

    override suspend fun share(params: FileSource, screen: ScreenHandle): FileResult {
        // The file keeps its name for the app that receives it, so it gets a folder of its own.
        val file = withContext(Dispatchers.IO) {
            File(shell.newFile("share").apply { mkdirs() }, nameOf(params)).also { file ->
                open(params).use { from -> file.outputStream().use { from.copyTo(it) } }
            }
        }
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.mnwui.files", file)
        val send = Intent(Intent.ACTION_SEND).setType(params.type).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // The share sheet reads the grant, and its preview, from here.
        send.clipData = ClipData.newRawUri(null, uri)
        orUnavailable { shell.launch(ActivityResultContracts.StartActivityForResult(), Intent.createChooser(send, null)) }
        return FileResult(true)
    }

    private fun nameOf(source: FileSource): String =
        source.name.substringAfterLast('/').takeUnless { it.isBlank() || it == "." || it == ".." } ?: throw BridgeException("bad_params", "name: ${source.name}")

    private fun open(source: FileSource): InputStream {
        source.url?.let { url -> return shell.fileOf(url)?.inputStream() ?: throw BridgeException("bad_params", "not a file of the shell: $url") }
        val data = source.data ?: throw BridgeException("bad_params", "url or data is needed")
        return try {
            Base64.decode(data, Base64.DEFAULT).inputStream()
        } catch (_: IllegalArgumentException) {
            throw BridgeException("bad_params", "data is not base64")
        }
    }

    private suspend fun <T> orUnavailable(block: suspend () -> T): T = try {
        block()
    } catch (error: ActivityNotFoundException) {
        throw BridgeException("unavailable", error.message ?: "no app for this")
    }

    private companion object {
        const val DEFAULT_TYPE = "application/octet-stream"
    }
}

private class ShellDisplay(private val shell: Shell) : DisplayModule {
    /** Android looks at this only while the view is in sight, so covered and closed screens stop counting. */
    override suspend fun keepAwake(params: KeepAwakeParams, screen: ScreenHandle) {
        shell.viewOf(screen)?.keepScreenOn = params.enabled
    }
}
