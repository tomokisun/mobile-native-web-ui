package dev.mnwui.push

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import dev.mnwui.R
import dev.mnwui.contract.NotificationPayload
import dev.mnwui.shell.Shell
import org.json.JSONObject
import java.lang.ref.WeakReference

/** Shows notifications and connects them to the shell. A push service calls [receive]. */
object PushNotifications {
    private const val EXTRA = "dev.mnwui.notification"

    @Volatile
    private var shell: WeakReference<Shell>? = null

    /**
     * Shows a message that arrived and tells the visible screen about it. Without a title and a
     * body it only reaches the screen. Any thread may call it.
     *
     * @param channelId A channel the app created. The default one is used when it does not exist.
     * @param count What launchers that draw a number add to the badge.
     */
    fun receive(context: Context, notification: NotificationPayload, channelId: String? = null, count: Int? = null) {
        val visible = shell?.get()?.takeIf { it.isInFront }
        visible?.notificationReceived(notification)
        if (notification.title == null && notification.body == null) return
        if (visible == null || visible.configuration.showsNotificationsInForeground) show(context, notification, channelId, count)
    }

    // Without the permission Android drops the notification.
    @SuppressLint("MissingPermission")
    private fun show(context: Context, notification: NotificationPayload, channelId: String?, count: Int?) {
        val manager = NotificationManagerCompat.from(context)
        val channel = channelId?.takeIf { manager.getNotificationChannel(it) != null } ?: createChannel(context)
        // With these flags a running activity gets the tap in onNewIntent, with its screens as they are.
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            ?.putExtra(EXTRA, notification.toJson().toString())
        val content = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.mnwui_push)
            .setContentTitle(notification.title)
            .setContentText(notification.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(notification.body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
        if (count != null) content.setNumber(count)
        if (open != null) {
            val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            content.setContentIntent(PendingIntent.getActivity(context, notification.id.hashCode(), open, flags))
        }
        manager.notify(notification.id, 0, content.build())
    }

    /** Creates the default channel. Android shows its name in the settings of the app. */
    internal fun createChannel(context: Context): String {
        val id = context.getString(R.string.mnwui_push_channel)
        val channel = NotificationChannel(id, context.getString(R.string.mnwui_push_channel_name), NotificationManager.IMPORTANCE_HIGH)
        NotificationManagerCompat.from(context).createNotificationChannel(channel)
        return id
    }

    internal fun attach(shell: Shell) {
        this.shell = WeakReference(shell)
    }

    internal fun detach(shell: Shell) {
        if (this.shell?.get() === shell) this.shell = null
    }

    /** The notification whose tap sent [intent]. Each one is returned once. */
    internal fun takeOpened(intent: Intent, provider: PushProvider?): NotificationPayload? {
        // Started again from the list of recent apps, not by a tap.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
        // Any app can start the activity with extras of its own making.
        val own = intent.getStringExtra(EXTRA) ?: return provider?.openedBy(intent)
        intent.removeExtra(EXTRA)
        return runCatching { NotificationPayload.fromJson(JSONObject(own)) }.getOrNull()
    }
}
