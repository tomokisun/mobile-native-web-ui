package dev.mnwui.organizer

import android.content.ActivityNotFoundException
import android.content.Intent
import android.provider.CalendarContract
import android.provider.ContactsContract.CommonDataKinds.Email
import android.provider.ContactsContract.CommonDataKinds.Phone
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.NativeExtension
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.shell.Shell
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Contact picker and calendar editor: `ShellConfiguration(extensions = ::organizerExtensions)`.
 * Other apps do both, so this one needs no permission.
 */
fun organizerExtensions(shell: Shell): List<NativeExtension> = listOf(ShellContacts(shell), ShellCalendar(shell))

private suspend fun Shell.start(intent: Intent): ActivityResult = try {
    launch(ActivityResultContracts.StartActivityForResult(), intent)
} catch (error: ActivityNotFoundException) {
    throw BridgeException("unavailable", error.message ?: "no app for this")
}

private class ShellContacts(private val shell: Shell) : ContactsModule {
    override suspend fun pick(params: PickContactParams, screen: ScreenHandle): PickContactResult {
        // The answer comes with the right to read this one row.
        val (rows, columns) = when (params.field) {
            ContactField.Phone -> Phone.CONTENT_URI to arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER)
            ContactField.Email -> Email.CONTENT_URI to arrayOf(Email.DISPLAY_NAME_PRIMARY, Email.ADDRESS)
        }
        val row = shell.start(Intent(Intent.ACTION_PICK, rows)).data?.data ?: return PickContactResult()
        val contact = withContext(Dispatchers.IO) {
            shell.activity.contentResolver.query(row, columns, null, null, null)?.use {
                if (it.moveToFirst()) PickedContact(it.getString(0).orEmpty(), it.getString(1).orEmpty()) else null
            }
        }
        return PickContactResult(contact)
    }
}

private class ShellCalendar(private val shell: Shell) : CalendarModule {
    override suspend fun addEvent(params: CalendarEvent, screen: ScreenHandle): AddEventResult {
        val end = params.end ?: (params.start + HOUR_MS)
        if (end < params.start) throw BridgeException("bad_params", "end is before start")
        shell.start(
            Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, params.start.toLong())
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end.toLong())
                .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, params.allDay ?: false)
                .putExtra(CalendarContract.Events.TITLE, params.title)
                .putExtra(CalendarContract.Events.EVENT_LOCATION, params.location)
                .putExtra(CalendarContract.Events.DESCRIPTION, params.notes),
        )
        // Calendar apps answer "cancelled" whatever the user did.
        return AddEventResult()
    }

    private companion object {
        const val HOUR_MS = 3_600_000.0
    }
}
