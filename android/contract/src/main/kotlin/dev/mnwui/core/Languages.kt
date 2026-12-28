package dev.mnwui.core

import dev.mnwui.contract.BarButton
import dev.mnwui.contract.InternalMnwuiApi
import dev.mnwui.contract.Manifest
import dev.mnwui.contract.ManifestLocale
import dev.mnwui.contract.ManifestRoute
import dev.mnwui.contract.ScreenOptions
import dev.mnwui.contract.ShellLanguage
import dev.mnwui.contract.TextDirection

/**
 * Picks the language of the app. The rules match packages/bridge/src/locales.ts and all platforms
 * are tested against packages/bridge/fixtures/locales.json.
 */
@InternalMnwuiApi
object Languages {
    /** Old codes that systems still report, and codes that stand for the same language. */
    private val aliases = mapOf("iw" to "he", "in" to "id", "ji" to "yi", "tl" to "fil", "nb" to "no")
    private val rtlLanguages = setOf("ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi")
    private val rtlScripts = setOf("adlm", "arab", "hebr", "nkoo", "rohg", "syrc", "thaa")
    private val traditional = setOf("TW", "HK", "MO")
    private val regionPattern = Regex("[a-z]{2}|\\d{3}")
    private val scriptPattern = Regex("[a-z]{4}")

    private class Tag(val language: String, val script: String?, val region: String?)

    private fun parse(tag: String): Tag {
        val all = tag.lowercase().split('-', '_')
        val language = aliases[all[0]] ?: all[0]
        // What follows a single letter is an extension.
        val parts = all.drop(1).takeWhile { it.length != 1 }
        val region = parts.firstOrNull(regionPattern::matches)?.uppercase()
        val script = parts.firstOrNull(scriptPattern::matches)
            ?: if (language == "zh") (if (region in traditional) "hant" else "hans") else null
        return Tag(language, script, region)
    }

    fun directionOf(tag: String): TextDirection {
        val parsed = parse(tag)
        val isRtl = if (parsed.script != null) parsed.script in rtlScripts else parsed.language in rtlLanguages
        return if (isRtl) TextDirection.Rtl else TextDirection.Ltr
    }

    /** Null when the bundle does not declare its languages. [clock] is `h12` or `h23`. */
    fun pick(locales: List<String>, preferred: List<String>, chosen: String?, clock: String?): ShellLanguage? {
        if (locales.isEmpty()) return null
        val kept = chosen?.takeIf { it in locales }
        val locale = kept ?: preferred.firstNotNullOfOrNull { bestMatch(locales, it) } ?: locales[0]
        val own = parse(locale)
        val tags = preferred.map(::parse)
        val region = tags.firstOrNull { it.language == own.language && it.region != null }?.region ?: tags.firstNotNullOfOrNull { it.region }
        val base = if (own.region != null || region == null) locale else "$locale-$region"
        // Noon is 0 on a Japanese 12 hour clock.
        val cycle = if (clock == "h12" && own.language == "ja") "h11" else clock
        return ShellLanguage(locale, directionOf(locale), if (cycle == null) base else "$base-u-hc-$cycle", locales, kept)
    }

    /** The one of [locales] that stands for [tag], for example `zh-Hant` for `zh-TW`. */
    fun bestMatch(locales: List<String>, tag: String): String? {
        val wanted = parse(tag)
        return locales.filter { parse(it).language == wanted.language }.maxByOrNull {
            val have = parse(it)
            val region = if (have.region == wanted.region) 2 else if (have.region == null) 1 else 0
            region + if (have.script == wanted.script) 3 else 0
        }
    }
}

/** The manifest with its titles in the language [tag]. */
@InternalMnwuiApi
fun Manifest.translated(tag: String?): Manifest {
    val strings = locales?.firstOrNull { it.tag == tag }?.takeIf { it.strings.length() > 0 } ?: return this
    return copy(tabs = tabs.map { it.copy(title = strings[it.title]) }, routes = routes.map { it.translated(strings) })
}

private fun ManifestRoute.translated(strings: ManifestLocale) = copy(options = options?.translated(strings))

private fun ScreenOptions.translated(strings: ManifestLocale) = copy(
    title = title?.let(strings::get),
    backTitle = backTitle?.let(strings::get),
    leftButtons = leftButtons?.map { it.translated(strings) },
    rightButtons = rightButtons?.map { it.translated(strings) },
)

private fun BarButton.translated(strings: ManifestLocale) = copy(
    title = title?.let(strings::get),
    accessibilityLabel = accessibilityLabel?.let(strings::get),
    menu = menu?.map { it.copy(title = strings[it.title]) },
)

private operator fun ManifestLocale.get(title: String): String = strings.optString(title, title)
