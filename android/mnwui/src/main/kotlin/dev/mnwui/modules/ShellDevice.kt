package dev.mnwui.modules

import android.Manifest.permission
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.location.LocationManagerCompat
import dev.mnwui.contract.AuthenticateParams
import dev.mnwui.contract.AuthenticateResult
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.DeviceModule
import dev.mnwui.contract.ImageSource
import dev.mnwui.contract.PermissionName
import dev.mnwui.contract.PermissionParams
import dev.mnwui.contract.PermissionResult
import dev.mnwui.contract.PermissionStatus
import dev.mnwui.contract.PickImageParams
import dev.mnwui.contract.PickImageResult
import dev.mnwui.contract.PickedImage
import dev.mnwui.contract.Position
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.ShareParams
import dev.mnwui.contract.ShareResult
import dev.mnwui.shell.Shell
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.util.UUID
import kotlin.math.max

/** Only for the camera; its own class so it cannot clash with the app's FileProvider. */
class MnwuiFileProvider : FileProvider()

/**
 * The app declares CAMERA, ACCESS_FINE_LOCATION or ACCESS_COARSE_LOCATION, USE_BIOMETRIC and
 * POST_NOTIFICATIONS in its manifest for the features it uses.
 */
internal class ShellDevice(private val shell: Shell) : DeviceModule {
    private val activity get() = shell.activity
    private val asked by lazy { activity.getSharedPreferences("dev.mnwui.permissions", Context.MODE_PRIVATE) }

    internal suspend fun <I, O> launch(contract: ActivityResultContract<I, O>, input: I): O {
        val result = CompletableDeferred<O>()
        val launcher = activity.activityResultRegistry.register(UUID.randomUUID().toString(), contract) { result.complete(it) }
        try {
            launcher.launch(input)
            return result.await()
        } finally {
            launcher.unregister()
        }
    }

    override suspend fun share(params: ShareParams, screen: ScreenHandle): ShareResult {
        val text = listOfNotNull(params.text, params.url).joinToString("\n")
        if (text.isEmpty()) return ShareResult(false)
        val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).putExtra(Intent.EXTRA_TITLE, params.title)
        // The share sheet never says what happened, so returning from it counts as completed.
        launch(ActivityResultContracts.StartActivityForResult(), Intent.createChooser(intent, params.title))
        return ShareResult(true)
    }

    override suspend fun pickImage(params: PickImageParams, screen: ScreenHandle): PickImageResult {
        val maxSize = params.maxSize ?: DEFAULT_IMAGE_SIZE
        if (!(maxSize >= 1)) throw BridgeException("bad_params", "maxSize: $maxSize")
        val images = PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
        val uris: List<Uri> = when {
            params.source == ImageSource.Camera -> listOfNotNull(takePicture())
            params.multiple == true -> launch(ActivityResultContracts.PickMultipleVisualMedia(), images)
            else -> listOfNotNull(launch(ActivityResultContracts.PickVisualMedia(), images))
        }
        return withContext(Dispatchers.IO) { PickImageResult(uris.map { publish(it, maxSize) }) }
    }

    internal suspend fun takePicture(): Uri? {
        if (!activity.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) throw BridgeException("unavailable", "no camera")
        // An app that declares CAMERA must hold it before starting the camera app.
        if (declares(permission.CAMERA) && request(PermissionName.Camera) != PermissionStatus.Granted) {
            throw BridgeException("permission_denied", "camera")
        }
        val file = shell.environment.newFile("jpg")
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.mnwui.files", file)
        return uri.takeIf { launch(ActivityResultContracts.TakePicture(), it) }
    }

    private fun publish(uri: Uri, maxSize: Double): PickedImage {
        // ImageDecoder also applies the EXIF orientation.
        val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(activity.contentResolver, uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val ratio = maxSize / max(info.size.width, info.size.height)
            if (ratio < 1) decoder.setTargetSize((info.size.width * ratio).toInt().coerceAtLeast(1), (info.size.height * ratio).toInt().coerceAtLeast(1))
        }
        val file = shell.environment.newFile("jpg")
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 85, it) }
        return PickedImage(shell.environment.urlOf(file), bitmap.width.toDouble(), bitmap.height.toDouble()).also { bitmap.recycle() }
    }

    @SuppressLint("MissingPermission")
    override suspend fun getPosition(screen: ScreenHandle): Position {
        if (request(PermissionName.Location) != PermissionStatus.Granted) throw BridgeException("permission_denied", "location")
        val manager = activity.getSystemService(LocationManager::class.java)
        val fine = ContextCompat.checkSelfPermission(activity, permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val candidates = if (fine) listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER) else listOf(LocationManager.NETWORK_PROVIDER)
        val provider = candidates.firstOrNull { it in manager.allProviders && manager.isProviderEnabled(it) }
            ?: throw BridgeException("location_failed", "location is turned off")
        val location: Location = suspendCancellableCoroutine { continuation ->
            val signal = CancellationSignal()
            continuation.invokeOnCancellation { signal.cancel() }
            LocationManagerCompat.getCurrentLocation(manager, provider, signal, ContextCompat.getMainExecutor(activity)) { continuation.finish(it) }
        } ?: throw BridgeException("location_failed", "no position")
        return Position(location.latitude, location.longitude, location.accuracy.toDouble(), location.time.toDouble())
    }

    @SuppressLint("MissingPermission")
    override suspend fun authenticate(params: AuthenticateParams, screen: ScreenHandle): AuthenticateResult {
        if (!activity.getSystemService(KeyguardManager::class.java).isDeviceSecure) throw BridgeException("unavailable", "no biometrics or screen lock")
        val builder = BiometricPrompt.Builder(activity).setTitle(params.reason)
        if (Build.VERSION.SDK_INT >= 30) {
            builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        } else {
            @Suppress("DEPRECATION")
            builder.setDeviceCredentialAllowed(true)
        }
        return suspendCancellableCoroutine { continuation ->
            val signal = CancellationSignal()
            continuation.invokeOnCancellation { signal.cancel() }
            val callback = object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = continuation.finish(AuthenticateResult(true))
                override fun onAuthenticationError(code: Int, message: CharSequence) = continuation.finish(AuthenticateResult(false))
            }
            builder.build().authenticate(signal, ContextCompat.getMainExecutor(activity), callback)
        }
    }

    override suspend fun getPermission(params: PermissionParams, screen: ScreenHandle) = PermissionResult(status(params.name))

    override suspend fun requestPermission(params: PermissionParams, screen: ScreenHandle) = PermissionResult(request(params.name))

    private fun declares(name: String): Boolean =
        activity.packageManager.getPackageInfo(activity.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions?.contains(name) == true

    private fun permissionsFor(name: PermissionName): List<String> = when (name) {
        PermissionName.Camera -> listOf(permission.CAMERA)
        PermissionName.Location -> listOf(permission.ACCESS_FINE_LOCATION, permission.ACCESS_COARSE_LOCATION)
        PermissionName.Notifications -> if (Build.VERSION.SDK_INT >= 33) listOf(permission.POST_NOTIFICATIONS) else emptyList()
    }.filter(::declares)

    private fun status(name: PermissionName): PermissionStatus {
        if (name == PermissionName.Notifications && Build.VERSION.SDK_INT < 33) {
            return if (NotificationManagerCompat.from(activity).areNotificationsEnabled()) PermissionStatus.Granted else PermissionStatus.Denied
        }
        val permissions = permissionsFor(name)
        if (permissions.any { ContextCompat.checkSelfPermission(activity, it) == PackageManager.PERMISSION_GRANTED }) return PermissionStatus.Granted
        // Android does not tell "never asked" from "denied for good", so the first request is remembered.
        val askedBefore = asked.getBoolean(name.wire, false)
        return if (permissions.isEmpty() || askedBefore) PermissionStatus.Denied else PermissionStatus.Undetermined
    }

    internal suspend fun request(name: PermissionName): PermissionStatus {
        val permissions = permissionsFor(name)
        if (status(name) == PermissionStatus.Granted || permissions.isEmpty()) return status(name)
        launch(ActivityResultContracts.RequestMultiplePermissions(), permissions.toTypedArray())
        asked.edit().putBoolean(name.wire, true).apply()
        return status(name)
    }

    private companion object {
        const val DEFAULT_IMAGE_SIZE = 2048.0
    }
}
