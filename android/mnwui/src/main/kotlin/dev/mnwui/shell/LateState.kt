package dev.mnwui.shell

import android.os.Bundle
import android.util.AtomicFile
import java.io.File
import java.io.IOException
import java.util.UUID

/**
 * Android takes the state of an activity once, while it stops. The last input can still be on its way from the page
 * then, so what arrives later goes to a file, which replaces the state it belongs to when the activity comes back.
 */
internal class LateState(directory: File) {
    private companion object {
        const val STATE = "state"
        const val ID = "id"
    }

    private val file = AtomicFile(File(directory, "mnwui-state"))
    /** Set from when Android took the state until the activity starts again. */
    private var id: String? = null

    fun save(state: String): Bundle {
        val next = UUID.randomUUID().toString()
        id = next
        return Bundle().apply {
            putString(STATE, state)
            putString(ID, next)
        }
    }

    fun restore(saved: Bundle): String? {
        val late = try { file.readFully().decodeToString() } catch (_: IOException) { "" }
        val id = saved.getString(ID)
        android.util.Log.i("MNWUI", "EXP restores ${if (id != null && late.startsWith(id)) "late" else "saved"}")
        return if (id != null && late.startsWith(id)) late.removePrefix(id) else saved.getString(STATE)
    }

    /** Does nothing while Android can still ask for the state. */
    fun changed(state: () -> String) {
        val id = id ?: return
        android.util.Log.i("MNWUI", "EXP late ${state()}")
        // Written before this returns, because the process can end at any time.
        try {
            val stream = file.startWrite()
            try {
                stream.write((id + state()).encodeToByteArray())
                file.finishWrite(stream)
            } catch (_: IOException) {
                file.failWrite(stream)
            }
        } catch (_: IOException) {
            // Without space, what Android has is what comes back.
        }
    }

    fun started() {
        id = null
        file.delete()
    }
}
