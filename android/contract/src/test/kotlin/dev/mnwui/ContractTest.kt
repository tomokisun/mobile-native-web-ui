package dev.mnwui

import dev.mnwui.contract.BarButton
import dev.mnwui.contract.BarButtonStyle
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.ImpactParams
import dev.mnwui.contract.Manifest
import dev.mnwui.contract.ManifestLocale
import dev.mnwui.contract.ManifestRoute
import dev.mnwui.contract.ManifestTab
import dev.mnwui.contract.MenuItem
import dev.mnwui.contract.OpenParams
import dev.mnwui.contract.Presentation
import dev.mnwui.contract.QueryEntry
import dev.mnwui.contract.ScreenOptions
import dev.mnwui.contract.SheetDetent
import dev.mnwui.contract.StoreSetParams
import dev.mnwui.core.Languages
import dev.mnwui.core.RouteTable
import dev.mnwui.core.SharedStore
import dev.mnwui.core.translated
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class ContractTest {
    @Test
    fun routesMatchTheSharedFixture() {
        val fixture = JSONObject(File(System.getProperty("fixtures"), "routes.json").readText())
        val table = RouteTable(fixture.getJSONArray("patterns").map { ManifestRoute(it as String, Presentation.Push) })
        fixture.getJSONArray("cases").forEach { item ->
            item as JSONObject
            val path = item.getString("path")
            val match = table.match("$path?q=1")
            assertEquals(item.opt("pattern").takeUnless { it == JSONObject.NULL }, match?.route?.pattern, path)
            assertEquals(item.getJSONObject("params").toMap(), match?.params ?: emptyMap(), path)
        }
    }

    @Test
    fun languagesMatchTheSharedFixture() {
        val fixture = JSONObject(File(System.getProperty("fixtures"), "locales.json").readText())
        fixture.getJSONArray("cases").forEach { item ->
            item as JSONObject
            val strings = { key: String -> item.getJSONArray(key).map { it as String } }
            val chosen = item.optString("chosen").ifEmpty { null }
            val language = Languages.pick(strings("locales"), strings("preferred"), chosen, item.optString("clock").ifEmpty { null })!!
            val name = item.getString("name")
            assertEquals(item.getString("locale"), language.locale, name)
            assertEquals(item.getString("direction"), language.direction.wire, name)
            assertEquals(item.getString("formatLocale"), language.formatLocale, name)
            assertEquals(chosen?.takeIf { it in language.locales }, language.chosen, name)
        }
        assertNull(Languages.pick(emptyList(), listOf("ar"), null, null))
    }

    @Test
    fun titlesOfTheManifestAreTranslated() {
        val options = ScreenOptions(
            title = "設定", largeTitle = true, rightButtons = listOf(BarButton("a", accessibilityLabel = "共有", menu = listOf(MenuItem("d", "削除")))),
        )
        val manifest = Manifest(
            1, "1", "1", tabs = listOf(ManifestTab("s", "設定", "/")), routes = listOf(ManifestRoute("/", Presentation.TabRoot, options)),
            locales = listOf(ManifestLocale("ja", JSONObject()), ManifestLocale("en", JSONObject(mapOf("設定" to "Settings", "削除" to "Delete")))),
        )
        val english = manifest.translated("en")
        assertEquals("Settings", english.tabs[0].title)
        val button = english.routes[0].options!!.rightButtons!![0]
        assertEquals(listOf("Settings", "共有", "Delete"), listOf(english.routes[0].options!!.title, button.accessibilityLabel, button.menu!![0].title))
        assertEquals("設定", manifest.translated("ja").tabs[0].title)
    }

    @Test
    fun optionsSurviveARoundTrip() {
        val options = ScreenOptions(
            title = "x", largeTitle = true, sheetDetents = listOf(SheetDetent.Medium),
            rightButtons = listOf(BarButton("a", style = BarButtonStyle.Prominent, menu = listOf(MenuItem("m", "M")))),
        )
        assertEquals(options, ScreenOptions.fromJson(JSONObject(options.toJson().toString())))
    }

    @Test
    fun badParamsAreReported() {
        assertEquals("bad_params", assertFailsWith<BridgeException> { OpenParams.fromJson(JSONObject("""{"url":1}""")) }.code)
        assertFailsWith<BridgeException> { ImpactParams.fromJson(JSONObject("""{"style":"unknown"}""")) }
        assertNull(OpenParams.fromJson(JSONObject("""{"url":"/","tappedAt":null}""")).tappedAt)
        assertEquals("""{"value":null,"key":"a"}""".let(::JSONObject).toMap(), StoreSetParams("a", null).toJson().toMap())
    }

    @Test
    fun storeBroadcastsAndInvalidates() {
        val store = SharedStore()
        val topics = mutableListOf<String>()
        store.broadcast = { event, _ -> topics += event.topic }
        store["a"] = 1
        store["a"] = null
        assertNull(store["a"])
        for (hash in listOf("""["item","1"]""", """["item"]""", """["items"]""")) store.setQuery(QueryEntry(hash, "1", 1.0), null)
        store.invalidateQueries("""["item"]""", null)
        assertNull(store.query("""["item","1"]"""))
        assertNull(store.query("""["item"]"""))
        assertNotNull(store.query("""["items"]"""))
        assertEquals(listOf("store.changed", "store.changed") + List(3) { "store.queryChanged" } + "store.queriesInvalidated", topics)
    }
}
