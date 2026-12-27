package dev.mnwui.core

import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.InternalMnwuiApi
import dev.mnwui.contract.Release
import dev.mnwui.contract.ReleaseFeed
import dev.mnwui.contract.ReleaseFile
import dev.mnwui.contract.SignedRelease
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import java.util.UUID
import javax.net.ssl.SSLException

enum class UpdateResult {
    /** Runs from the next cold start. */
    Installed,
    UpToDate,

    /** Every newer release needs a newer shell or is still rolling out to other devices. */
    NotEligible,

    /** The newest release failed to start on this device before. */
    Rejected,
}

/** An update that failed for a [reason] worth counting: `http_404`, `corrupt`. */
@InternalMnwuiApi
class UpdateException(val reason: String, message: String) : IOException(message)

/** Why an update failed, without the addresses and paths in its message. iOS uses the same words. */
@InternalMnwuiApi
fun updateFailure(error: Throwable): String = when (error) {
    is UpdateException -> error.reason
    is SecurityException -> "untrusted"
    is JSONException, is BridgeException, is IllegalArgumentException -> "corrupt"
    is SocketException, is SocketTimeoutException, is UnknownHostException, is SSLException -> "network"
    else -> "other"
}

/**
 * Installs signed web bundles next to the one inside the app.
 *
 * A bundle only changes at a cold start, so WebViews never mix versions. One that cannot draw its first screen in
 * [MAX_ATTEMPTS] launches is dropped for the one before it.
 */
@InternalMnwuiApi
class BundleUpdater(
    private val directory: File,
    publicKey: String,
    private val shellVersion: String,
    /** When the bundle inside the app was built, and its files. */
    private val embeddedBuiltAt: Double,
    private val embedded: (path: String) -> ByteArray?,
    /** Fetches `release.json` or a path next to it. */
    private val fetch: suspend (path: String) -> ByteArray,
) {
    companion object {
        const val FEED = "release.json"
        const val MAX_ATTEMPTS = 2
        private const val STATE = "state.json"

        fun compareVersions(a: String, b: String): Int {
            val (x, y) = listOf(a, b).map { version -> version.split(".").map { it.toIntOrNull() ?: 0 } }
            return (0 until maxOf(x.size, y.size)).map { x.getOrElse(it) { 0 }.compareTo(y.getOrElse(it) { 0 }) }.firstOrNull { it != 0 } ?: 0
        }

        internal fun sha256(data: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }

        /** Rejects paths that would leave the bundle directory. */
        internal fun isSafe(path: String) =
            '\\' !in path && path.split("/").none { it.isEmpty() || it == "." || it == ".." }
    }

    private data class Bundle(val id: String, val createdAt: Double) {
        fun toJson(): JSONObject = JSONObject().put("id", id).put("createdAt", createdAt)
    }

    private class State(
        val installId: String,
        var installed: Bundle? = null,
        /** Launches of [installed] that have not drawn a screen yet. Null once one did. */
        var attempts: Int? = null,
        /** What to return to while [installed] is unproven. */
        var previous: Bundle? = null,
        var pending: Bundle? = null,
        val rejected: MutableSet<String> = linkedSetOf(),
        /** `createdAt` of the newest release ever taken. It stays when that release is dropped, so older feeds bring nothing back. */
        var newest: Double = 0.0,
    )

    private val key: PublicKey = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(publicKey)))
    private val checking = Mutex()
    private val lock = Any()
    private val state = readState()

    /** [State.attempts] as this launch counted it. Null when the running bundle has proven itself. */
    private var counted: Int? = null

    private var didRevert = false

    /** Picks the bundle for this process. Null means the one inside the app. Call once, before any WebView loads. */
    fun launch(): File? = synchronized(lock) {
        fun Bundle?.usable() = this?.takeIf { it.createdAt > embeddedBuiltAt && File(folder(it), "mnwui.json").exists() }
        with(state) {
            previous = previous.usable()
            if (installed.usable() == null) {
                installed = previous
                attempts = null
                previous = null
            }
            pending.usable()?.let {
                if (attempts == null) previous = installed
                installed = it
                attempts = 0
            }
            pending = null
            val tried = attempts
            if (tried != null && tried >= MAX_ATTEMPTS) {
                rejected += installed!!.id
                installed = previous
                previous = null
                attempts = null
                didRevert = true
            } else if (tried != null) {
                attempts = tried + 1
            }
            counted = attempts
            if (installed != null || File(directory, STATE).exists()) trySave()
            installed?.let(::folder)
        }
    }

    /** Whether [launch] gave up on a bundle that could not draw its first screen. True once, however many shells ask. */
    fun takeReverted(): Boolean = didRevert.also { didRevert = false }

    /**
     * While the first screen waits for its data the launch does not count: a user who gives up on a slow network
     * says nothing about the bundle.
     */
    fun setWaiting(waiting: Boolean): Unit = synchronized(lock) {
        val counted = counted ?: return@synchronized
        state.attempts = if (waiting) counted - 1 else counted
        trySave()
    }

    /** The running bundle works. */
    fun confirm(): Unit = synchronized(lock) {
        counted = null
        if (state.attempts != null) {
            state.attempts = null
            state.previous = null
            trySave()
        }
        removeUnused()
    }

    /** Downloads the newest release this device is eligible for. */
    suspend fun check(): UpdateResult = checking.withLock {
        withContext(Dispatchers.IO) {
            // The install id decides the rollout share, so it has to outlive this process.
            synchronized(lock) { if (!File(directory, STATE).exists()) save() }
            val releases = ReleaseFeed.fromJson(JSONObject(fetch(FEED).decodeToString())).releases.map { verified(it) }
            val release = releases.firstOrNull(::isEligible)
            // What a release that is no longer the newest left behind.
            File(directory, "staging").listFiles()?.filter { it.name != release?.let(::id) }?.forEach { it.deleteRecursively() }
            when {
                release == null -> if (releases.isEmpty()) UpdateResult.UpToDate else UpdateResult.NotEligible
                release.createdAt <= newestKnown() || release.createdAt < newestTaken() ->
                    if (releases.any { it.createdAt > maxOf(newestKnown(), newestTaken()) }) UpdateResult.NotEligible else UpdateResult.UpToDate
                else -> install(release)
            }
        }
    }

    private fun verified(entry: SignedRelease): Release {
        val data = Base64.getDecoder().decode(entry.payload)
        // Signatures of other keys are for other versions of the app.
        val valid = entry.signatures.any { signature ->
            runCatching {
                Signature.getInstance("SHA256withECDSA").run {
                    initVerify(key)
                    update(data)
                    verify(Base64.getDecoder().decode(signature))
                }
            }.getOrDefault(false)
        }
        if (!valid) throw SecurityException("a release is not signed with this app's key")
        return Release.fromJson(JSONObject(data.decodeToString()))
    }

    private fun isEligible(release: Release): Boolean {
        if (release.version != 1 || compareVersions(shellVersion, release.minShellVersion) < 0) return false
        // Stable per device and bundle, so raising the share only adds devices.
        val bucket = sha256("${state.installId}:${id(release)}".toByteArray()).take(8).toLong(16) / 4294967296.0
        return bucket < release.rollout
    }

    private fun id(release: Release): String =
        sha256(release.files.sortedBy { it.path }.joinToString("") { "${it.path}\n${it.sha256}\n" }.toByteArray())

    private fun newestKnown(): Double = synchronized(lock) {
        maxOf(embeddedBuiltAt, state.installed?.createdAt ?: 0.0, state.pending?.createdAt ?: 0.0)
    }

    private fun newestTaken(): Double = synchronized(lock) { state.newest }

    private suspend fun install(release: Release): UpdateResult {
        val bundle = Bundle(id(release), release.createdAt)
        synchronized(lock) {
            if (bundle.id in state.rejected) return UpdateResult.Rejected
            // The same files were signed again, for a wider rollout or to undo a release that has not run yet.
            if (bundle.id == state.installed?.id) {
                state.installed = bundle
                state.pending = null
                take(bundle)
                return UpdateResult.UpToDate
            }
            if (bundle.id == state.pending?.id) {
                state.pending = bundle
                take(bundle)
                return UpdateResult.Installed
            }
        }
        release.files.firstOrNull { !isSafe(it.path) }?.let { throw SecurityException("unsafe path: ${it.path}") }
        val paths = release.files.map { it.path }
        if ("index.html" !in paths || "mnwui.json" !in paths) throw UpdateException("corrupt", "the release has no index.html or mnwui.json")

        val current = synchronized(lock) { state.installed }?.let { installed -> { path: String -> File(folder(installed), path).readOrNull() } } ?: embedded
        if (synchronized(lock) { state.installed } == null && release.files.all { matches(it, embedded(it.path)) }) {
            synchronized(lock) {
                state.pending = null
                take(bundle)
            }
            return UpdateResult.UpToDate
        }

        // An interrupted download continues from the files already here.
        val staging = File(directory, "staging/${bundle.id}")
        for (file in release.files) {
            val target = File(staging, file.path)
            if (matches(file, target.readOrNull())) continue
            val data = current(file.path).takeIf { matches(file, it) }
                ?: fromDelta(file, current)
                ?: Delta.inflate(fetch("files/${file.sha256}"), file.size)
            if (!matches(file, data)) throw UpdateException("corrupt", "${file.path} does not match the release")
            target.parentFile!!.mkdirs()
            target.writeBytes(data)
        }
        synchronized(lock) {
            val folder = folder(bundle)
            folder.deleteRecursively()
            folder.parentFile!!.mkdirs()
            if (!staging.renameTo(folder)) throw IOException("could not move the release into place")
            state.pending = bundle
            take(bundle)
        }
        return UpdateResult.Installed
    }

    private fun take(bundle: Bundle) {
        state.newest = maxOf(state.newest, bundle.createdAt)
        save()
    }

    /** Null when no delta starts from a file of the [current] bundle, or its result is not the file. */
    private suspend fun fromDelta(file: ReleaseFile, current: (String) -> ByteArray?): ByteArray? {
        for (delta in file.deltas.orEmpty()) {
            val base = current(delta.path)?.takeIf { sha256(it).startsWith(delta.base) } ?: continue
            // Whatever goes wrong here, the whole file still works.
            val data = try {
                Delta.apply(base, Delta.inflate(fetch("deltas/${delta.base}-${file.sha256}"), Delta.maxSize(file.size)), file.size)
            } catch (_: IOException) {
                null
            }
            if (matches(file, data)) return data
        }
        return null
    }

    private fun matches(file: ReleaseFile, data: ByteArray?) = data != null && data.size == file.size && sha256(data) == file.sha256

    private fun File.readOrNull(): ByteArray? = if (isFile) readBytes() else null

    private fun folder(bundle: Bundle) = File(directory, "bundles/${bundle.id}")

    private fun removeUnused() {
        val used = listOfNotNull(state.installed, state.previous, state.pending).map { it.id }
        File(directory, "bundles").listFiles()?.filter { it.name !in used }?.forEach { it.deleteRecursively() }
    }

    private fun readState(): State {
        val json = runCatching { JSONObject(File(directory, STATE).readText()) }.getOrNull() ?: return State(UUID.randomUUID().toString())
        fun bundle(name: String) = json.optJSONObject(name)?.let { Bundle(it.getString("id"), it.getDouble("createdAt")) }
        val rejected = json.optJSONArray("rejected") ?: JSONArray()
        return State(
            json.getString("installId"), bundle("installed"), if (json.has("attempts")) json.getInt("attempts") else null,
            bundle("previous"), bundle("pending"), (0 until rejected.length()).mapTo(linkedSetOf()) { rejected.getString(it) },
            json.optDouble("newest", 0.0),
        )
    }

    /** A full disk must not keep the app from starting. */
    private fun trySave() {
        try { save() } catch (_: IOException) {}
    }

    private fun save() {
        val json = JSONObject()
            .put("installId", state.installId)
            .putOpt("installed", state.installed?.toJson())
            .putOpt("attempts", state.attempts)
            .putOpt("previous", state.previous?.toJson())
            .putOpt("pending", state.pending?.toJson())
            .put("rejected", JSONArray(state.rejected))
            .put("newest", state.newest)
        directory.mkdirs()
        val temporary = File(directory, "$STATE.tmp")
        temporary.writeText(json.toString())
        if (!temporary.renameTo(File(directory, STATE))) throw IOException("could not save the update state")
    }
}
