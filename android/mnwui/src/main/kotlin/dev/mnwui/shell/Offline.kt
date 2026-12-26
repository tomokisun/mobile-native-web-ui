package dev.mnwui.shell

import android.content.Context
import dev.mnwui.contract.QueryEntry
import dev.mnwui.core.OfflineStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import java.io.File

/** The [OfflineStore] of this process, on a thread of its own that takes one task after the other. Main thread only. */
internal class Offline private constructor(private val directory: File) {
    /** Told when the waiting writes changed, or when a screen that was sending is gone. */
    val listeners = mutableSetOf<() -> Unit>()

    @OptIn(ExperimentalCoroutinesApi::class)
    private val files = Dispatchers.IO.limitedParallelism(1)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val store by lazy { OfflineStore(directory) }
    private var sessions = 0

    suspend fun <T> use(block: OfflineStore.() -> T): T = withContext(files) { store.block() }

    /** A full disk only costs the use without a connection. */
    fun post(block: OfflineStore.() -> Unit) {
        scope.launch { runCatching { use(block) } }
    }

    suspend fun query(hash: String): QueryEntry? {
        val session = sessions
        val entry = use { queries.read(hash) }
        return entry.takeIf { session == sessions }
    }

    fun writesChanged() = listeners.toList().forEach { it() }

    fun release(screen: String) {
        scope.launch { if (use { outbox.release(screen) }) writesChanged() }
    }

    /** Returns once nothing of another user is left, because the app may end right after a logout. */
    fun sessionChanged(user: String?) {
        sessions++
        runBlocking { runCatching { use { sessionChanged(user) } } }
        writesChanged()
    }

    companion object {
        private var shared: Offline? = null

        fun of(context: Context, user: String?, bundleVersion: String): Offline =
            // Not backed up: it belongs to this device and may be old by the time a backup is restored.
            (shared ?: Offline(File(context.applicationContext.noBackupFilesDir, "mnwui-offline")).also { shared = it })
                .apply { post { open(user, bundleVersion) } }
    }
}
