package dev.mnwui.core

import dev.mnwui.contract.ContractCapabilities
import dev.mnwui.contract.InternalMnwuiApi
import dev.mnwui.contract.NativeExtension
import dev.mnwui.contract.ScreenHandle
import org.json.JSONObject

/** The app's own modules by name. */
@InternalMnwuiApi
class ExtensionSet(extensions: List<NativeExtension>) {
    private val modules = extensions.associateBy { it.extensionName }

    init {
        val builtIn = ContractCapabilities.versions.keys.map { it.substringBefore('.') }.toSet()
        require(modules.size == extensions.size) { "MNWUI: two extensions share a name: ${extensions.map { it.extensionName }}" }
        val taken = modules.keys.filter { it in builtIn }
        require(taken.isEmpty()) { "MNWUI: the SDK already has a module named $taken. Use configureModules to replace it" }
    }

    /** Everything the web can call, the SDK's own methods included. */
    val capabilities: Map<String, Int> = ContractCapabilities.versions + modules.values.flatMap { module ->
        module.extensionVersions.map { (method, version) -> "${module.extensionName}.$method" to version }
    }

    /** Whether `module.method` is one of the app's. */
    operator fun contains(method: String): Boolean = method.substringBefore('.') in modules

    /** Answers `module.method`, or passes it on when the module is not one of these. */
    suspend fun dispatch(method: String, params: JSONObject, screen: ScreenHandle, otherwise: suspend () -> JSONObject?): JSONObject? {
        val module = modules[method.substringBefore('.')] ?: return otherwise()
        return module.dispatch(method.substringAfter('.'), params, screen)
    }
}
