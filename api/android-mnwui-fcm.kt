// The public API of the Gradle module :mnwui-fcm. Written by `npm run api`; do not edit.

// android/mnwui-fcm/src/main/kotlin/dev/mnwui/fcm/FcmPush.kt
class FcmPush : PushProvider
  override suspend fun register(context: Context): PushRegistration
  override fun openedBy(intent: Intent): NotificationPayload?
  companion object
    fun receive(context: Context, message: RemoteMessage)
open class FcmPushService : FirebaseMessagingService()
  override fun onMessageReceived(message: RemoteMessage)
