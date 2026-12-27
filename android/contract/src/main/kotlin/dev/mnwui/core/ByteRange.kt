package dev.mnwui.core

import dev.mnwui.contract.InternalMnwuiApi

private val RANGE = Regex("bytes=(\\d*)-(\\d*)")

/** The bytes a `Range` header asks for. Null for anything but one satisfiable range, which gets the whole file. */
@InternalMnwuiApi
fun partOf(range: String, length: Long): LongRange? {
    val (first, last) = RANGE.matchEntire(range)?.destructured?.toList()?.map(String::toLongOrNull) ?: return null
    val start = first ?: maxOf(0, length - (last ?: 0))
    val end = if (first == null) length - 1 else minOf(last ?: Long.MAX_VALUE, length - 1)
    return (start..end).takeUnless { it.isEmpty() }
}
