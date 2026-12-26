package dev.mnwui.core

import java.util.zip.DataFormatException
import java.util.zip.Inflater

/** Reads what `mnwui-release` compressed. The format is described in packages/release/src/delta.ts. */
internal object Delta {
    /** The longest delta of a file: every copy it lists is longer than its numbers. */
    fun maxSize(size: Int): Int = (size.toLong() * 2 + 64).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()

    /** Undoes raw deflate. Stops at [limit], so a small download cannot fill the memory. */
    fun inflate(data: ByteArray, limit: Int): ByteArray {
        val inflater = Inflater(true)
        try {
            inflater.setInput(data)
            var out = ByteArray(minOf(limit.toLong(), data.size * 4L + 64).toInt())
            var size = 0
            while (true) {
                // One more byte than the limit tells a file that ends there from one that goes on.
                if (size == out.size) out = out.copyOf(minOf(limit + 1L, out.size * 2L + 1).toInt())
                val read = inflater.inflate(out, size, out.size - size)
                size += read
                if (size > limit) throw UpdateException("corrupt", "larger than the release says")
                if (inflater.finished()) return out.copyOf(size)
                if (read == 0) throw UpdateException("corrupt", "the download ends early")
            }
        } catch (error: DataFormatException) {
            throw UpdateException("corrupt", error.message ?: "not deflated")
        } finally {
            inflater.end()
        }
    }

    fun apply(base: ByteArray, delta: ByteArray, size: Int): ByteArray {
        val out = ByteArray(size)
        var written = 0
        var at = 0
        var position = 0L

        fun number(): Long {
            var value = 0L
            for (shift in 0..35 step 7) {
                if (at == delta.size) break
                val byte = delta[at++].toInt()
                value = value or ((byte and 0x7f).toLong() shl shift)
                if (byte >= 0) return value
            }
            throw UpdateException("corrupt", "broken delta")
        }

        fun copy(from: ByteArray, start: Long, length: Long) {
            if (start < 0 || start + length > from.size || length > size - written) throw UpdateException("corrupt", "broken delta")
            from.copyInto(out, written, start.toInt(), (start + length).toInt())
            written += length.toInt()
        }

        while (at < delta.size) {
            val added = number()
            copy(delta, at.toLong(), added)
            at += added.toInt()
            val length = number()
            val distance = number()
            position += if (distance % 2 == 0L) distance / 2 else -(distance + 1) / 2
            copy(base, position, length)
            position += length
        }
        if (written != size) throw UpdateException("corrupt", "broken delta")
        return out
    }
}
