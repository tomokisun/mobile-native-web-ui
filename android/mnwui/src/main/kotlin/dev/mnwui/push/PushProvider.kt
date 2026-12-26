package dev.mnwui.push

import android.content.Context
import android.content.Intent
import dev.mnwui.contract.NotificationPayload
import dev.mnwui.contract.PushRegistration

/** The service that brings notifications. `FcmPush` in `mnwui-fcm` is the one for Firebase. */
interface PushProvider {
    /** Asks the service for the address of this device. */
    suspend fun register(context: Context): PushRegistration

    /** The message behind an intent, when the service shows notifications itself and a tap on one started the activity. */
    fun openedBy(intent: Intent): NotificationPayload? = null
}
