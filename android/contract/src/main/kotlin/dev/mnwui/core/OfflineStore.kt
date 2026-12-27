package dev.mnwui.core

import dev.mnwui.contract.InternalMnwuiApi
import dev.mnwui.contract.NextWrite
import dev.mnwui.contract.PendingWrite
import dev.mnwui.contract.QueryEntry
import dev.mnwui.contract.WriteOutcome
import dev.mnwui.contract.WriteOutcomeParams
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * What the app keeps on the device for use without a connection: saved query data and writes that wait.
 * Everything in here belongs to one user. It reads and writes files, so use it from one background thread.
 */
@InternalMnwuiApi
class OfflineStore(private val directory: File) {
    val queries = SavedQueries(File(directory, "queries"))
    val outbox = Outbox(File(directory, "outbox"))
    private val owner = File(directory, "owner")
    private var bundleVersion = ""

    /**
     * Call before anything else. Drops everything of another user, and saved data that another version of
     * the web bundle fetched, because it may have another shape.
     */
    fun open(user: String?, bundleVersion: String) {
        this.bundleVersion = bundleVersion
        val now = ownerOf(user)
        val before = savedOwner()
        if (before == now) return
        queries.clear()
        if (before?.first() != now.first()) outbox.clear()
        owner.replaceWith(now.joinToString("\n"))
    }

    /**
     * After every login and logout. Writes only stay when [user] is known to be the one they belong to, as after
     * a session that expired.
     */
    fun sessionChanged(user: String?) {
        val now = ownerOf(user)
        queries.clear()
        if (user == null || savedOwner()?.first() != now.first()) outbox.clear()
        owner.replaceWith(now.joinToString("\n"))
    }

    private fun ownerOf(user: String?) = listOf(user?.let { BundleUpdater.sha256(it.toByteArray()) }.orEmpty(), bundleVersion)
    private fun savedOwner() = runCatching { owner.readText().split("\n", limit = 2) }.getOrNull()
}

/** Query data that outlives the app. One file per query: when it was fetched, its hash and its data, a line each. */
@InternalMnwuiApi
class SavedQueries(private val directory: File) {
    fun read(hash: String): QueryEntry? {
        val (updatedAt, saved, data) = fileOf(hash).readParts() ?: return null
        return if (saved == hash) QueryEntry(hash, data, updatedAt.toDoubleOrNull() ?: 0.0) else null
    }

    fun write(entry: QueryEntry) {
        if (entry.data.length > MAX_BYTES / 4) return
        fileOf(entry.hash).replaceWith("${entry.updatedAt}\n${entry.hash}\n${entry.data}")
        val files = files()
        var count = files.size
        var bytes = files.sumOf { it.length() }
        if (count <= MAX_FILES && bytes <= MAX_BYTES) return
        // A little more than needed, so that this does not happen at every write.
        for (file in files.sortedBy { it.readParts()?.first()?.toDoubleOrNull() ?: 0.0 }) {
            if (count <= MAX_FILES * 9 / 10 && bytes <= MAX_BYTES * 9 / 10) return
            count--
            bytes -= file.length()
            file.delete()
        }
    }

    /** Keeps the data for as long as nothing newer can be fetched. */
    fun invalidate(keyPrefix: String) {
        for (file in files()) {
            val hash = runCatching { file.useLines { it.elementAtOrNull(1) } }.getOrNull() ?: continue
            if (!SharedStore.matches(hash, keyPrefix)) continue
            val (_, _, data) = file.readParts() ?: continue
            file.replaceWith("0\n$hash\n$data")
        }
    }

    fun clear() {
        directory.deleteRecursively()
    }

    private fun fileOf(hash: String) = File(directory, BundleUpdater.sha256(hash.toByteArray()))
    private fun files() = directory.listFiles().orEmpty().toList()
    private fun File.readParts() = runCatching { readText().split("\n", limit = 3) }.getOrNull()?.takeIf { it.size == 3 }

    private companion object {
        const val MAX_FILES = 256
        const val MAX_BYTES = 20_000_000L
    }
}

/** Writes that wait for the server, oldest first, a file each. Only one screen at a time gets to send. */
@InternalMnwuiApi
class Outbox(private val directory: File, private val now: () -> Long = { System.nanoTime() / 1_000_000 }) {
    private class Entry(val file: File, val write: PendingWrite)
    private class Sending(val id: String, val by: Any, val until: Long)

    private var entries: List<Entry> = directory.listFiles().orEmpty().filter { it.name.toLongOrNull() != null }.sortedBy { it.name }.mapNotNull { file ->
        runCatching { Entry(file, PendingWrite.fromJson(JSONObject(file.readText()))) }.getOrNull()
    }
    private var sending: Sending? = null

    val writes: List<PendingWrite> get() = entries.map { it.write }

    fun add(write: PendingWrite) {
        if (entries.any { it.write.id == write.id }) return
        val last = entries.lastOrNull()?.file?.name?.toLongOrNull() ?: 0
        val entry = Entry(File(directory, "%016d".format(last + 1)), write)
        entry.save()
        entries += entry
    }

    fun take(by: Any): NextWrite {
        val next = entries.firstOrNull { it.write.error == null }?.write ?: return NextWrite()
        if (sending.let { it != null && it.by != by && now() < it.until }) return NextWrite(busy = true)
        sending = Sending(next.id, by, now() + SENDING_MS)
        return NextWrite(next)
    }

    fun finish(result: WriteOutcomeParams, by: Any) {
        val isSender = sending.let { it?.id == result.id && it.by == by }
        if (isSender) sending = null
        when (result.outcome) {
            // True even when it took so long that another screen is at it by now.
            WriteOutcome.Sent -> remove(result.id)
            WriteOutcome.Refused -> if (isSender) replace(result.id) { it.copy(error = result.error.orEmpty()) }
            WriteOutcome.Retry -> Unit
        }
    }

    fun retry(id: String): Unit = replace(id) { it.copy(error = null) }

    fun remove(id: String) {
        entries.filter { it.write.id == id }.forEach { it.file.delete() }
        entries = entries.filter { it.write.id != id }
    }

    /** The screen is gone. True when it was sending. */
    fun release(by: Any): Boolean = (sending?.by == by).also { if (it) sending = null }

    fun clear() {
        directory.deleteRecursively()
        entries = emptyList()
        sending = null
    }

    private fun replace(id: String, change: (PendingWrite) -> PendingWrite) {
        entries = entries.map { if (it.write.id == id) Entry(it.file, change(it.write)).apply { save() } else it }
    }

    private fun Entry.save() = file.replaceWith(write.toJson().toString())

    private companion object {
        /** Longer than a page waits for an answer, so that two never send the same write. */
        const val SENDING_MS = 60_000L
    }
}

/** Either the old or the new text is there, also when the app ends in between. */
private fun File.replaceWith(text: String) {
    val folder = parentFile!!
    if (!folder.isDirectory && !folder.mkdirs()) throw IOException("cannot create $folder")
    val next = File(folder, "$name.tmp")
    next.outputStream().use {
        it.write(text.toByteArray())
        it.fd.sync()
    }
    Files.move(next.toPath(), toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
}
