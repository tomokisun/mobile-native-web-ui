package dev.mnwui.modules

import android.Manifest.permission
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.EditText
import android.widget.FrameLayout
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import dev.mnwui.contract.PermissionName
import dev.mnwui.contract.PermissionStatus
import dev.mnwui.shell.Shell
import kotlinx.coroutines.launch

/** What browsers bring along: `alert()`, `confirm()`, `prompt()`, file inputs and permissions of a page. */
internal class PageUi(private val shell: Shell) : WebChromeClient() {
    private val device by lazy { ShellDevice(shell) }

    override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean = show(message, result, null, null) { result.confirm() }

    override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean =
        show(message, result, null, android.R.string.cancel) { result.confirm() }

    override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String?, result: JsPromptResult): Boolean {
        val input = EditText(shell.activity).apply {
            setText(defaultValue)
            setSelection(text.length)
        }
        val field = FrameLayout(shell.activity).apply {
            val margin = (20 * resources.displayMetrics.density).toInt()
            setPadding(margin, 0, margin, 0)
            addView(input)
        }
        return show(message, result, field, android.R.string.cancel) { result.confirm(input.text.toString()) }
    }

    /** The page stands still until [result] is answered, so every way out of the dialog answers it. */
    private fun show(message: String, result: JsResult, content: View?, cancel: Int?, confirm: () -> Unit): Boolean {
        if (shell.activity.isFinishing || shell.activity.isDestroyed) return false
        var isAnswered = false
        val answer = { action: () -> Unit ->
            if (!isAnswered) {
                isAnswered = true
                action()
            }
        }
        MaterialAlertDialogBuilder(shell.activity).setMessage(message).setView(content)
            .setPositiveButton(android.R.string.ok) { _, _ -> answer(confirm) }
            .apply { if (cancel != null) setNegativeButton(cancel) { _, _ -> answer(result::cancel) } }
            .setOnDismissListener { answer(result::cancel) }
            .show()
        return true
    }

    override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
        shell.scope.launch {
            // Without an answer the page can never open a file again.
            var files: Array<Uri>? = null
            try {
                files = if (params.isCaptureEnabled) device.takePicture()?.let { arrayOf(it) } else pickFiles(params)
            } catch (_: Exception) {
                // No camera, no permission or no app that has files.
            } finally {
                callback.onReceiveValue(files)
            }
        }
        return true
    }

    private suspend fun pickFiles(params: FileChooserParams): Array<Uri>? {
        val types = params.acceptTypes.flatMap { it.split(",") }.map(String::trim).filter(String::isNotEmpty).mapNotNull(::mimeType)
        val intent = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(types.singleOrNull() ?: "*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
        if (types.size > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
        val result = device.launch(ActivityResultContracts.StartActivityForResult(), Intent.createChooser(intent, params.title))
        val data = result.data?.takeIf { result.resultCode == Activity.RESULT_OK } ?: return null
        val clip = data.clipData ?: return data.data?.let { arrayOf(it) }
        return Array(clip.itemCount) { clip.getItemAt(it).uri }
    }

    /** `accept` holds MIME types and file extensions. */
    private fun mimeType(accept: String): String? =
        if (accept.startsWith(".")) android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(accept.drop(1).lowercase()) else accept

    override fun onPermissionRequest(request: PermissionRequest) {
        shell.scope.launch {
            val granted = request.resources.filter { isOwn(request.origin) && isGranted(it) }
            if (granted.isEmpty()) request.deny() else request.grant(granted.toTypedArray())
        }
    }

    private suspend fun isGranted(resource: String): Boolean = when (resource) {
        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> device.request(PermissionName.Camera) == PermissionStatus.Granted
        PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
            ContextCompat.checkSelfPermission(shell.activity, permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED ||
                device.launch(ActivityResultContracts.RequestPermission(), permission.RECORD_AUDIO)
        else -> false
    }

    override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
        shell.scope.launch {
            callback.invoke(origin, isOwn(Uri.parse(origin)) && device.request(PermissionName.Location) == PermissionStatus.Granted, false)
        }
    }

    private fun isOwn(origin: Uri) = origin.toString().trimEnd('/') == shell.environment.origin
}
