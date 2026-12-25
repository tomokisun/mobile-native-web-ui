package com.example.mnwui.demo.uitests

import org.junit.Assert.assertEquals
import org.junit.Test

/** The CI script serves demo/releases on port 8790 (see tools/make-releases.mjs). */
class UpdateTest : DemoTest() {
    private val server = "http://127.0.0.1:8790"

    private fun launchUpdatingFrom(release: String, reset: Boolean) = launch(
        reset = reset,
        extras = mapOf("demoUpdateURL" to "$server/$release/release.json", "demoUpdateKey" to get("$server/public-key.txt")),
    )

    private fun expectBundle(version: String) {
        openTab("アカウント")
        expect("バンドル $version")
    }

    @Test
    fun OTA01_updateRunsFromNextColdStartOnly() {
        launchUpdatingFrom("good", reset = true)
        expectBundle("1.0.0")
        assertEquals("Installed", debug("check-updates"))
        openTab("商品")
        openItem("トートバッグ 1")
        assertEquals("1.0.0", state().bundle)
        stop()
        launchUpdatingFrom("good", reset = false)
        expectBundle("2.0.0")
        assertEquals("2.0.0", state().bundle)
    }

    @Test
    fun OTA02_wrongSignatureIsNotUsed() = expectUnused("wrong-key", "error")

    @Test
    fun OTA02_tamperedFileIsNotUsed() = expectUnused("tampered", "error")

    @Test
    fun OTA03_bundleForNewerShellIsNotUsed() = expectUnused("newer-shell", "NotEligible")

    private fun expectUnused(release: String, result: String) {
        launchUpdatingFrom(release, reset = true)
        expectBundle("1.0.0")
        assertEquals(result, debug("check-updates"))
        stop()
        launchUpdatingFrom(release, reset = false)
        expectBundle("1.0.0")
    }

    @Test
    fun OTA04_bundleThatCannotStartIsRolledBack() {
        launchUpdatingFrom("broken", reset = true)
        expectBundle("1.0.0")
        assertEquals("Installed", debug("check-updates"))
        repeat(2) {
            stop()
            launchUpdatingFrom("broken", reset = false)
            eventually("the update did not run") { state().bundle == "3.0.0" }
        }
        stop()
        launchUpdatingFrom("broken", reset = false)
        expectBundle("1.0.0")
    }
}
