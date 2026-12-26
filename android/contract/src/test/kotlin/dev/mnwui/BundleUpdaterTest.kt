package dev.mnwui

import dev.mnwui.contract.Release
import dev.mnwui.contract.ReleaseFeed
import dev.mnwui.contract.ReleaseFile
import dev.mnwui.contract.SignedRelease
import dev.mnwui.core.BundleUpdater
import dev.mnwui.core.UpdateResult
import dev.mnwui.core.updateFailure
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class BundleUpdaterTest {
    private val keys = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    private val directory: File = Files.createTempDirectory("mnwui").toFile()
    private val embedded = bundle("1.0.0")
    private val server = HashMap<String, ByteArray>()
    private val requested = mutableListOf<String>()

    @AfterTest
    fun clean() {
        directory.deleteRecursively()
    }

    private fun bundle(version: String) = mapOf(
        "mnwui.json" to """{"bundleVersion":"$version"}""", "index.html" to "<!doctype html>", "assets/app.js" to "run('$version')",
    ).mapValues { it.value.toByteArray() }

    private fun sha256(data: ByteArray) = MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }

    private fun deflate(data: ByteArray): ByteArray = ByteArrayOutputStream().also { out ->
        DeflaterOutputStream(out, Deflater(9, true)).use { it.write(data) }
    }.toByteArray()

    private fun release(files: Map<String, ByteArray>, at: Double, rollout: Double = 1.0, minShell: String = "0.1.0"): Release {
        files.values.forEach { server["files/${sha256(it)}"] = deflate(it) }
        return Release(1, "x", minShell, at, rollout, files.map { (path, data) -> ReleaseFile(path, sha256(data), data.size) })
    }

    private fun serve(vararg releases: Release) {
        val signed = releases.map { release ->
            val payload = release.toJson().toString().toByteArray()
            val signature = Signature.getInstance("SHA256withECDSA").run { initSign(keys.private); update(payload); sign() }
            SignedRelease(Base64.getEncoder().encodeToString(payload), listOf(Base64.getEncoder().encodeToString(signature)))
        }
        server[BundleUpdater.FEED] = ReleaseFeed(signed).toJson().toString().toByteArray()
    }

    /** A new updater stands for a new process. */
    private fun process(builtAt: Double = 100.0) = BundleUpdater(
        directory, Base64.getEncoder().encodeToString(keys.public.encoded), "0.1.0", builtAt, embedded::get,
    ) { path -> requested += path; server[path] ?: throw IOException("404 $path") }

    private fun BundleUpdater.checkNow() = runBlocking { check() }
    private fun File?.version() = this?.let { JSONObject(File(it, "mnwui.json").readText()).getString("bundleVersion") }

    @Test
    fun installsAtTheNextLaunchAndDownloadsOnlyChanges() {
        serve(release(bundle("1.1.0"), 200.0))
        val first = process()
        assertNull(first.launch())
        assertEquals(UpdateResult.Installed, first.checkNow())
        assertEquals(UpdateResult.UpToDate, first.checkNow())
        assertFalse("files/${sha256(embedded["index.html"]!!)}" in requested)
        assertEquals(2, requested.count { it.startsWith("files/") })
        assertEquals("1.1.0", process().launch().version())
    }

    @Test
    fun returnsToThePreviousBundleWhenTheFirstScreenNeverDraws() {
        serve(release(bundle("1.1.0"), 200.0))
        process().run { launch(); checkNow() }
        process().run { launch(); confirm() }
        serve(release(bundle("1.2.0"), 300.0))
        process().run { launch(); checkNow() }
        repeat(BundleUpdater.MAX_ATTEMPTS) { assertEquals("1.2.0", process().launch().version()) }
        val after = process()
        assertFalse(after.takeReverted())
        assertEquals("1.1.0", after.launch().version())
        assertEquals(listOf(true, false), List(2) { after.takeReverted() })
        // Signing the same files again does not bring them back.
        serve(release(bundle("1.2.0"), 400.0))
        assertEquals(UpdateResult.Rejected, after.checkNow())
        after.confirm()
        assertEquals(1, File(directory, "bundles").list()!!.size)
        assertEquals("1.1.0", process().launch().version())
    }

    @Test
    fun rejectsForeignSignaturesAndBrokenFiles() {
        val target = release(bundle("1.1.0"), 200.0)
        serve(target)
        val updater = process().apply { launch() }
        server["files/${target.files.first { it.path == "assets/app.js" }.sha256}"] = deflate("evil".toByteArray())
        assertEquals("corrupt", updateFailure(assertFailsWith<IOException> { updater.checkNow() }))
        // Far more than the release says.
        server["files/${target.files.first { it.path == "assets/app.js" }.sha256}"] = deflate(ByteArray(10_000_000))
        assertEquals("corrupt", updateFailure(assertFailsWith<IOException> { updater.checkNow() }))
        serve(release(bundle("1.1.0") + ("../../x" to "evil".toByteArray()), 200.0))
        assertFailsWith<SecurityException> { updater.checkNow() }
        val feed = JSONObject(server[BundleUpdater.FEED]!!.decodeToString())
        val entry = feed.getJSONArray("releases").getJSONObject(0)
        entry.put("payload", Base64.getEncoder().encodeToString("{}".toByteArray()))
        server[BundleUpdater.FEED] = feed.toString().toByteArray()
        assertEquals("untrusted", updateFailure(assertFailsWith<SecurityException> { updater.checkNow() }))
        assertNull(process().launch())
    }

    @Test
    fun takesTheFirstEligibleRelease() {
        serve(release(bundle("3.0.0"), 400.0, minShell = "0.2.0"), release(bundle("2.0.0"), 300.0, rollout = 0.0), release(bundle("1.1.0"), 200.0))
        process().run {
            launch()
            assertEquals(UpdateResult.Installed, checkNow())
            assertEquals(UpdateResult.NotEligible, checkNow())
        }
        assertEquals("1.1.0", process().launch().version())
    }

    @Test
    fun rolloutReachesItsShareOfDevices() {
        serve(release(bundle("1.1.0"), 200.0, rollout = 0.3))
        val installed = (1..200).count {
            directory.deleteRecursively()
            process().run { launch(); checkNow() } == UpdateResult.Installed
        }
        assertTrue(installed in 35..85, "$installed of 200")
    }

    @Test
    fun rollbackAndAppUpdatesWin() {
        serve(release(bundle("1.1.0"), 200.0))
        process().run { launch(); checkNow() }
        process().run { launch(); confirm() }
        serve(release(embedded, 300.0))
        process().run { launch(); checkNow() }
        assertEquals("1.0.0", process().launch().version())
        // An app update brings a bundle newer than every release.
        val updated = process(builtAt = 500.0)
        assertNull(updated.launch())
        assertEquals(UpdateResult.UpToDate, updated.checkNow())
    }

    @Test
    fun rollingBackStopsAReleaseThatHasNotRunYet() {
        serve(release(bundle("1.1.0"), 200.0))
        val updater = process().apply { launch(); checkNow() }
        serve(release(embedded, 300.0))
        assertEquals(UpdateResult.UpToDate, updater.checkNow())
        assertNull(process().launch())
    }

    @Test
    fun waitingForDataIsNotAFailedLaunch() {
        serve(release(bundle("1.1.0"), 200.0))
        process().run { launch(); checkNow() }
        repeat(BundleUpdater.MAX_ATTEMPTS + 1) {
            process().run {
                assertEquals("1.1.0", launch().version())
                setWaiting(true)
            }
        }
        repeat(BundleUpdater.MAX_ATTEMPTS) {
            process().run {
                assertEquals("1.1.0", launch().version())
                setWaiting(true)
                setWaiting(false)
            }
        }
        assertNull(process().launch())
    }

    @Test
    fun removesAnInterruptedDownloadOnceItIsReplaced() {
        val lost = release(bundle("1.1.0") + ("assets/z.js" to "z".toByteArray()), 200.0)
        serve(lost)
        server -= "files/${sha256("z".toByteArray())}"
        val updater = process().apply { launch() }
        assertFailsWith<IOException> { updater.checkNow() }
        assertEquals(1, File(directory, "staging").list()!!.size)
        serve(release(bundle("1.2.0"), 300.0))
        assertEquals(UpdateResult.Installed, updater.checkNow())
        assertEquals(0, File(directory, "staging").list().orEmpty().size)
    }

    @Test
    fun startsWhenTheStateCannotBeSaved() {
        serve(release(bundle("1.1.0"), 200.0))
        process().run { launch(); checkNow() }
        // Nothing can be written over a directory, as on a full disk.
        File(directory, "state.json.tmp/x").mkdirs()
        process().run {
            assertEquals("1.1.0", launch().version())
            confirm()
        }
    }

    @Test
    fun theBundleInsideTheAppIsNotDownloadedAgain() {
        serve(release(embedded, 200.0))
        assertEquals(UpdateResult.UpToDate, process().apply { launch() }.checkNow())
        assertFalse(File(directory, "bundles").exists())
    }

    @Test
    fun readsWhatTheCliSigned() {
        val fixture = File(System.getProperty("fixtures"), "release")
        for (key in listOf("public-key.txt", "next-public-key.txt")) {
            directory.deleteRecursively()
            fun updater() = BundleUpdater(
                directory, File(fixture, key).readText().trim(), "0.1.0", 0.0, { path -> File(fixture, "embedded/$path").takeIf(File::isFile)?.readBytes() },
            ) { requested += it; File(fixture, it).readBytes() }
            // The script is only there as a delta, and the delta of the manifest is broken.
            updater().run { launch(); assertEquals(UpdateResult.Installed, checkNow()) }
            val bundle = updater().launch()!!
            assertEquals("1.1.0", bundle.version())
            assertTrue(File(bundle, "assets/app-BBBBBBBB.js").readText().endsWith("run('更新')"))
        }
        assertEquals(4, requested.count { it.startsWith("deltas/") })
        assertEquals(2, requested.count { it.startsWith("files/") })
    }

    @Test
    fun anOlderFeedDoesNotBringBackAnOlderRelease() {
        serve(release(bundle("1.1.0"), 200.0))
        process().run { launch(); checkNow() }
        process().run { launch(); confirm() }
        val skipped = release(bundle("1.2.0"), 300.0)
        serve(skipped)
        process().run { launch(); checkNow() }
        serve(release(bundle("1.3.0"), 400.0))
        // 1.2.0 is replaced before it ever runs.
        BundleUpdater(directory, Base64.getEncoder().encodeToString(keys.public.encoded), "0.1.0", 100.0, embedded::get) { server.getValue(it) }.checkNow()
        repeat(BundleUpdater.MAX_ATTEMPTS) { assertEquals("1.3.0", process().launch().version()) }
        val after = process()
        assertEquals("1.1.0", after.launch().version())
        serve(skipped)
        assertEquals(UpdateResult.UpToDate, after.checkNow())
        assertEquals("1.1.0", process().launch().version())
        // A rollback is signed again with a new time.
        serve(release(bundle("1.2.0"), 500.0))
        assertEquals(UpdateResult.Installed, process().apply { launch() }.checkNow())
        assertEquals("1.2.0", process().launch().version())
    }

    @Test
    fun comparesVersions() {
        assertTrue(BundleUpdater.compareVersions("0.10.0", "0.9") > 0)
        assertEquals(0, BundleUpdater.compareVersions("1.0", "1.0.0"))
    }
}
