package dev.mnwui.core

import dev.mnwui.contract.InternalMnwuiApi
import dev.mnwui.contract.ManifestRoute
import java.net.URLDecoder

@InternalMnwuiApi
class RouteMatch(val route: ManifestRoute, val params: Map<String, String>)

/**
 * Finds the manifest route for a URL. The rules match packages/bridge/src/routes.ts and all
 * platforms are tested against packages/bridge/fixtures/routes.json.
 */
@InternalMnwuiApi
class RouteTable(routes: List<ManifestRoute>) {
    private val routes = routes.map { it to split(it.pattern) }

    fun match(url: String): RouteMatch? {
        val segments = split(pathOf(url)).map(::decode)
        return routes
            .mapNotNull { (route, parts) -> matchParts(parts, segments)?.let { (params, rank) -> rank to RouteMatch(route, params) } }
            .maxByOrNull { (rank, _) -> rank }
            ?.second
    }

    companion object {
        fun pathOf(url: String): String = url.takeWhile { it != '?' && it != '#' }

        private fun split(path: String) = path.split('/').filter(String::isNotEmpty)

        private fun decode(segment: String): String =
            // URLDecoder also turns "+" into a space, which paths do not do.
            runCatching { URLDecoder.decode(segment.replace("+", "%2B"), "UTF-8") }.getOrDefault(segment)

        /** The rank compares as text: a literal is "3", `:param` "2", `*` "1", and a full match ends in "4". */
        private fun matchParts(parts: List<String>, segments: List<String>): Pair<Map<String, String>, String>? {
            val params = mutableMapOf<String, String>()
            val rank = StringBuilder()
            parts.forEachIndexed { index, part ->
                if (part == "*") {
                    params["*"] = segments.drop(index).joinToString("/")
                    return params to rank.append('1').toString()
                }
                val segment = segments.getOrNull(index) ?: return null
                when {
                    part.startsWith(":") -> {
                        params[part.drop(1)] = segment
                        rank.append('2')
                    }
                    part == segment -> rank.append('3')
                    else -> return null
                }
            }
            return if (parts.size == segments.size) params to rank.append('4').toString() else null
        }
    }
}
