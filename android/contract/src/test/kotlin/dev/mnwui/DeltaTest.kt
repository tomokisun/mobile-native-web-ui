package dev.mnwui

import dev.mnwui.core.Delta
import java.io.IOException
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertFailsWith

class DeltaTest {
    private val base = "0123456789".toByteArray()

    @Test
    fun joinsNewBytesAndCopies() {
        // "ab", 5 bytes from 2, then 3 bytes from 1 (6 before the end of the last copy).
        val delta = byteArrayOf(2, 'a'.code.toByte(), 'b'.code.toByte(), 5, 4, 0, 3, 11)
        assertContentEquals("ab23456123".toByteArray(), Delta.apply(base, delta, 10))
        assertContentEquals(ByteArray(0), Delta.apply(base, ByteArray(0), 0))
        assertFailsWith<IOException> { Delta.apply(base, delta, 9) }
        assertFailsWith<IOException> { Delta.apply(base, delta, 11) }
    }

    @Test
    fun brokenDeltasOnlyThrow() {
        assertFailsWith<IOException> { Delta.apply(base, byteArrayOf(0, 1, 1), 1) }
        assertFailsWith<IOException> { Delta.apply(base, byteArrayOf(0, 11, 0), 11) }
        val random = Random(1)
        repeat(20_000) {
            val delta = random.nextBytes(random.nextInt(1, 40))
            try { Delta.apply(base, delta, 20) } catch (_: IOException) {}
            try { Delta.inflate(delta, 20) } catch (_: IOException) {}
        }
    }
}
