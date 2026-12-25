package dev.mnwui.shell

import android.app.Activity
import android.view.View
import dev.mnwui.contract.AccessToken
import dev.mnwui.contract.Manifest
import dev.mnwui.contract.NativeModuleSet
import dev.mnwui.contract.ScreenHandle

/** Issues access tokens and runs the app's login flow. */
interface SessionProvider {
    /** `AccessToken()` when logged out. */
    suspend fun accessToken(forceRefresh: Boolean): AccessToken

    /** Returns whether the user is logged in afterwards. */
    suspend fun login(activity: Activity): Boolean
    suspend fun logout()
}

/** What a native replacement for a web screen gets. */
class NativeScreenContext internal constructor(
    val screen: ScreenHandle,
    val params: Map<String, String>,
    val shell: Shell,
)

class ShellConfiguration(
    /** The Vite build output inside `assets/`, with `mnwui.json` in it. */
    val webAssets: String = "web",
    /** Replaces `mnwui.json`. */
    val manifest: Manifest? = null,
    /** Loads the web app from a Vite dev server instead of the bundle, for example `http://10.0.2.2:5173`. */
    val devServer: String? = null,
    /** Resolves relative URLs of `external` routes. */
    val externalBaseUrl: String? = null,
    /** The push starts after this long even if the screen has not reported ready. */
    val readyTimeoutMs: Long = 150,
    /** Screens from the top of each stack that keep their WebView. */
    val liveWindow: Int = 2,
    /** WebViews waiting with the runtime evaluated. */
    val spareCount: Int = 1,
    val session: SessionProvider? = null,
    /** Native screens by the `native` name in the manifest. The shell draws the bar above them. */
    val nativeScreens: Map<String, (NativeScreenContext) -> View> = emptyMap(),
    /** Replaces or wraps bridge modules. */
    val configureModules: (NativeModuleSet) -> Unit = {},
    val onMetric: ((ShellMetric) -> Unit)? = null,
)
