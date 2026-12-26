package dev.mnwui.modules

import androidx.core.app.NotificationManagerCompat
import dev.mnwui.contract.BadgeParams
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.NotificationsModule
import dev.mnwui.contract.PushRegistration
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.push.PushNotifications
import dev.mnwui.shell.Shell

internal class ShellNotifications(private val shell: Shell) : NotificationsModule {
    override suspend fun register(screen: ScreenHandle): PushRegistration {
        val provider = shell.configuration.push ?: throw BridgeException("unavailable", "ShellConfiguration.push is not set")
        // Notifications the service shows itself use the channel too, and it must exist by then.
        PushNotifications.createChannel(shell.activity)
        return provider.register(shell.activity.applicationContext)
    }

    /** Android has no such number: launchers draw the badge from the notifications on display. */
    override suspend fun setBadge(params: BadgeParams, screen: ScreenHandle) {
        if (params.count < 0) throw BridgeException("bad_params", "count: ${params.count}")
    }

    override suspend fun clear(screen: ScreenHandle) = NotificationManagerCompat.from(shell.activity).cancelAll()
}
