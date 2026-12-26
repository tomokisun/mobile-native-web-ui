package dev.mnwui

import dev.mnwui.contract.PendingWrite
import dev.mnwui.contract.QueryEntry
import dev.mnwui.contract.WriteOutcome
import dev.mnwui.contract.WriteOutcomeParams
import dev.mnwui.core.OfflineStore
import dev.mnwui.core.Outbox
import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OfflineStoreTest {
    private val directory: File = createTempDirectory().toFile()

    @AfterTest
    fun delete() {
        directory.deleteRecursively()
    }

    /** The app starts again. */
    private fun open(user: String? = "ann", bundle: String = "1") = OfflineStore(directory).apply { open(user, bundle) }

    private fun entry(hash: String, data: String = "{\"a\":\"line\\n\"}", updatedAt: Double = 1000.0) = QueryEntry(hash, data, updatedAt, true)
    private fun write(id: String) = PendingWrite(id, "comment", "{\"text\":\"$id\"}", 5.0)
    private val OfflineStore.ids get() = outbox.writes.map { it.id }

    @Test
    fun savedQueriesOutliveTheApp() {
        open().queries.write(entry("[\"news\"]"))
        val saved = open().queries.read("[\"news\"]")
        assertEquals("{\"a\":\"line\\n\"}", saved?.data)
        assertEquals(1000.0, saved?.updatedAt)
        assertNull(open().queries.read("[\"other\"]"))
    }

    @Test
    fun invalidatedDataStaysAsALastResort() {
        val queries = open().queries
        val hashes = listOf("[\"item\",1]", "[\"item\",10]", "[\"items\"]", "[\"item\"]")
        hashes.forEach { queries.write(entry(it)) }
        queries.invalidate("[\"item\",1]")
        assertEquals(listOf(0.0, 1000.0, 1000.0, 1000.0), hashes.map { queries.read(it)!!.updatedAt })
        queries.invalidate("[\"item\"]")
        assertEquals(listOf(0.0, 0.0, 1000.0, 0.0), hashes.map { queries.read(it)!!.updatedAt })
        assertEquals("{\"a\":\"line\\n\"}", queries.read("[\"item\"]")!!.data)
    }

    @Test
    fun theOldestQueriesMakeRoom() {
        val queries = open().queries
        repeat(256) { queries.write(entry("[$it]", updatedAt = 1000.0 + it)) }
        assertEquals("[0]", queries.read("[0]")?.hash)
        queries.write(entry("[\"new\"]", updatedAt = 5000.0))
        assertNull(queries.read("[0]"))
        assertEquals(230, File(directory, "queries").list()!!.size)
        assertEquals("[\"new\"]", queries.read("[\"new\"]")?.hash)
    }

    @Test
    fun nothingIsLeftForAnotherUser() {
        open().apply {
            queries.write(entry("[1]"))
            outbox.add(write("a"))
        }
        assertEquals(listOf("a"), open().ids)
        // A new bundle may expect other data, but the writes are still the user's.
        open(bundle = "2").apply {
            assertNull(queries.read("[1]"))
            assertEquals(listOf("a"), ids)
            queries.write(entry("[1]"))
        }
        open(user = "ben", bundle = "2").apply {
            assertNull(queries.read("[1]"))
            assertEquals(emptyList(), ids)
        }
        assertTrue(directory.walk().filter { it.isFile }.all { it.name == "owner" })
        assertTrue("ben" !in File(directory, "owner").readText())
    }

    @Test
    fun onlyTheSameUserFindsTheirWritesAfterALogin() {
        fun after(user: String?, vararg logins: String?): List<String> {
            directory.deleteRecursively()
            val store = open(user)
            store.queries.write(entry("[1]"))
            store.outbox.add(write("a"))
            logins.forEach(store::sessionChanged)
            assertNull(store.queries.read("[1]"))
            // The next launch agrees.
            assertEquals(store.ids, open(logins.last()).ids)
            return store.ids
        }
        assertEquals(listOf("a"), after("ann", "ann"))
        assertEquals(emptyList(), after("ann", "ben"))
        assertEquals(emptyList(), after("ann", null))
        assertEquals(emptyList(), after("ann", null, "ann"))
        // The app does not say who it is.
        assertEquals(emptyList(), after(null, null))
    }

    @Test
    fun writesKeepTheirOrderAcrossLaunches() {
        val ids = (1..12).map { "w$it" }
        ids.take(6).forEach { open().outbox.add(write(it)) }
        val store = open()
        ids.drop(6).forEach { store.outbox.add(write(it)) }
        store.outbox.add(write("w3"))
        assertEquals(ids, open().ids)
        assertEquals(write("w1"), open().outbox.take("screen").write)
    }

    @Test
    fun oneScreenSendsAtATime() {
        var now = 0L
        val outbox = Outbox(File(directory, "outbox")) { now }
        assertNull(outbox.take("a").write)
        outbox.add(write("1"))
        outbox.add(write("2"))
        assertEquals("1", outbox.take("a").write?.id)
        assertEquals(true, outbox.take("b").busy)

        outbox.finish(WriteOutcomeParams("1", WriteOutcome.Retry), "a")
        assertEquals("1", outbox.take("b").write?.id)
        assertEquals(false, outbox.release("a"))
        assertEquals(true, outbox.release("b"))
        assertEquals("1", outbox.take("a").write?.id)

        // The page froze, and another one takes over. What the first one says about its success still counts.
        now += 60_000
        assertEquals("1", outbox.take("b").write?.id)
        outbox.finish(WriteOutcomeParams("1", WriteOutcome.Refused, "late"), "a")
        assertNull(outbox.writes.first().error)
        outbox.finish(WriteOutcomeParams("1", WriteOutcome.Sent), "a")
        assertEquals(listOf("2"), outbox.writes.map { it.id })
    }

    @Test
    fun refusedWritesWaitForTheUser() {
        val outbox = open().outbox
        outbox.add(write("1"))
        outbox.add(write("2"))
        outbox.take("a")
        outbox.finish(WriteOutcomeParams("1", WriteOutcome.Refused, "too long"), "a")
        assertEquals("2", outbox.take("a").write?.id)
        assertEquals(listOf("too long", null), open().outbox.writes.map { it.error })
        outbox.finish(WriteOutcomeParams("2", WriteOutcome.Sent), "a")
        assertEquals(null, outbox.take("a").write)
        outbox.retry("1")
        assertEquals("1", outbox.take("a").write?.id)
        outbox.remove("1")
        assertEquals(emptyList(), open().ids)
    }
}
