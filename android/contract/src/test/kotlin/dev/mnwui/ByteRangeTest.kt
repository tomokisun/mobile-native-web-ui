package dev.mnwui

import dev.mnwui.core.partOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ByteRangeTest {
    @Test
    fun partsOfAFile() {
        assertEquals(0L..3L, partOf("bytes=0-3", 10))
        assertEquals(4L..9L, partOf("bytes=4-", 10))
        assertEquals(7L..9L, partOf("bytes=-3", 10))
        assertEquals(8L..9L, partOf("bytes=8-99", 10))
        for (whole in listOf("bytes=10-", "bytes=5-2", "bytes=0-1,3-4", "bytes=-", "lines=0-1")) assertNull(partOf(whole, 10), whole)
    }
}
