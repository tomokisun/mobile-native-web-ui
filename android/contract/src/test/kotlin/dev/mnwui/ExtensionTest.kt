package dev.mnwui

import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.NativeExtension
import dev.mnwui.contract.Rect
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.core.ExtensionSet
import dev.mnwui.everything.Everything
import dev.mnwui.everything.EverythingEvents
import dev.mnwui.everything.EverythingModule
import dev.mnwui.everything.Kind
import dev.mnwui.everything.Part
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class ExtensionTest {
    private class Implementation : EverythingModule {
        val taken = mutableListOf<String>()
        override suspend fun echo(params: Everything, screen: ScreenHandle) = params
        override suspend fun nothing(screen: ScreenHandle) = Unit
        override suspend fun take(params: Part, screen: ScreenHandle) { taken += params.name + screen.url }
        override suspend fun make(screen: ScreenHandle) = Part("made")
    }

    private val screen = object : ScreenHandle {
        override val id = "1"
        override val url = "/here"
    }
    private val module = Implementation()
    private val set = ExtensionSet(listOf(module))
    private suspend fun call(method: String, params: String = "{}") =
        set.dispatch(method, JSONObject(params), screen) { JSONObject("""{"from":"sdk"}""") }

    @Test
    fun callsReachTheGeneratedInterface() = runTest {
        val sent = Everything(
            text = "t", count = 2, ratio = 1.5, `is` = true, any = null, record = JSONObject("""{"a":[1]}"""), records = listOf(JSONObject("""{"b":true}""")), tags = listOf("x"),
            kind = Kind.Code128, kinds = listOf(Kind._2d, Kind.In), parts = listOf(Part("p")), rect = Rect(1.0, 2.0, 3.0, 4.0), images = emptyList(),
        ).toJson().toString()
        assertEquals(JSONObject(sent).toMap(), JSONObject(call("everything.echo", sent).toString()).toMap())
        assertEquals("made", call("everything.make")?.getString("name"))
        assertEquals(null, call("everything.take", """{"name":"a"}"""))
        assertEquals(listOf("a/here"), module.taken)
        assertEquals("sdk", call("ui.alert")?.getString("from"))
        assertEquals(listOf(true, false), listOf("everything.make", "ui.alert").map { it in set })
    }

    @Test
    fun mistakesAreReported() = runTest {
        assertEquals("not_found", assertFailsWith<BridgeException> { call("everything.other") }.code)
        assertEquals("bad_params", assertFailsWith<BridgeException> { call("everything.take") }.code)
        assertFailsWith<IllegalArgumentException> { ExtensionSet(listOf(module, Implementation())) }
        assertFailsWith<IllegalArgumentException> {
            ExtensionSet(listOf(object : NativeExtension by module { override val extensionName = "ui" }))
        }
    }

    @Test
    fun capabilitiesAndEventsCarryTheModuleName() {
        assertEquals(3, set.capabilities["everything.echo"])
        assertEquals(1, set.capabilities["ui.alert"])
        val event = EverythingEvents.changed(Part("p"))
        assertEquals("everything.changed" to "p", event.topic to event.payload.getString("name"))
    }
}
