package dev.mnwui.fcm

import android.content.Context
import android.content.Intent
import com.google.android.gms.tasks.Task
import com.google.firebase.installations.FirebaseInstallations
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.NotificationPayload
import dev.mnwui.contract.PushRegistration
import dev.mnwui.contract.PushService
import dev.mnwui.push.PushNotifications
import dev.mnwui.push.PushProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONObject
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Set it as `ShellConfiguration.push`. The app also needs its `google-services.json`. */
class FcmPush : PushProvider {
    override suspend fun register(context: Context): PushRegistration = try {
        FirebaseMessaging.getInstance().register().await()
        PushRegistration(PushService.Fcm, FirebaseInstallations.getInstance().id.await())
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        // Without google-services.json there is no Firebase app; without a network no answer.
        throw BridgeException("unavailable", error.message ?: error.toString())
    }

    /** FCM puts the data of the message into the extras, next to its own. */
    override fun openedBy(intent: Intent): NotificationPayload? {
        val extras = intent.extras ?: return null
        val id = extras.getString(MESSAGE_ID) ?: return null
        intent.removeExtra(MESSAGE_ID)
        val data = extras.keySet().filterNot { it in OWN_KEYS || it.startsWith("google.") || it.startsWith("gcm.") }
            .mapNotNull { key -> extras.getString(key)?.let { key to it } }.toMap()
        return NotificationPayload(id, url = data["url"], data = JSONObject(data))
    }

    companion object {
        private const val MESSAGE_ID = "google.message_id"
        private val OWN_KEYS = setOf("from", "collapse_key")

        /** Hands a message to the shell. For apps with a messaging service of their own. */
        fun receive(context: Context, message: RemoteMessage) {
            val shown = message.notification
            val payload = NotificationPayload(
                message.messageId ?: UUID.randomUUID().toString(), shown?.title, shown?.body, message.data["url"], JSONObject(message.data.toMap()),
            )
            PushNotifications.receive(context, payload, shown?.channelId, shown?.notificationCount)
        }
    }
}

/** Receives data messages always, and notifications while the app is in front. FCM shows the others itself. */
open class FcmPushService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) = FcmPush.receive(this, message)
}

private suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { continuation ->
    addOnCompleteListener { task ->
        val error = task.exception
        when {
            error != null -> continuation.resumeWithException(error)
            task.isCanceled -> continuation.cancel()
            else -> continuation.resume(task.result)
        }
    }
}
