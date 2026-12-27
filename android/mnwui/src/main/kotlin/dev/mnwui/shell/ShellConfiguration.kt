package dev.mnwui.shell

import android.app.Activity
import android.view.View
import dev.mnwui.contract.AccessToken
import dev.mnwui.contract.Manifest
import dev.mnwui.contract.NativeExtension
import dev.mnwui.contract.NativeModuleSet
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.push.PushProvider
import dev.mnwui.telemetry.TelemetryConfiguration
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.milliseconds

/** Issues access tokens and runs the app's login flow. */
interface SessionProvider {
    /**
     * Who is logged in, by an id that never changes. Null when logged out. With it, writes that wait for a connection
     * survive when the same user logs in again; without it every login and logout drops them.
     */
    val userId: String? get() = null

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

/** Where signed web bundles come from. Publish them with `mnwui-release`. */
class UpdateConfiguration(
    /** Address of `release.json`. */
    val url: String,
    /** The key printed by `mnwui-release keygen`. */
    val publicKey: String,
    /** Checks run after launch and when the app returns to the foreground, at most this often. */
    val checkInterval: Duration = 1.hours,
)

class ShellConfiguration(
    /** The Vite build output inside `assets/`, with `mnwui.json` in it. */
    val webAssets: String = "web",
    /** Replaces `mnwui.json`. */
    val manifest: Manifest? = null,
    /** Loads the web app from a Vite dev server instead of the bundle, for example `http://10.0.2.2:5173`. Release builds of the app ignore it. */
    val devServer: String? = null,
    /** Resolves relative URLs of `external` routes. */
    val externalBaseUrl: String? = null,
    /** The push starts after this long even if the screen has not reported ready. */
    val readyTimeout: Duration = 150.milliseconds,
    /** Screens from the top of each stack that keep their WebView. */
    val liveWindow: Int = 2,
    /** WebViews waiting with the runtime evaluated. */
    val spareCount: Int = 1,
    /** Without it the app only runs the bundle it ships with. */
    val updates: UpdateConfiguration? = null,
    val session: SessionProvider? = null,
    /** Where push notifications come from, for example `FcmPush()` from `mnwui-fcm`. */
    val push: PushProvider? = null,
    /** Shows notifications that arrive while the app is in front. */
    val showsNotificationsInForeground: Boolean = true,
    /** Colours the bars like the web, when `mnwui({ theme })` is set. False keeps the colours of the app's theme. */
    val followsWebTheme: Boolean = true,
    /** Native screens by the `native` name in the manifest. The shell draws the bar above them. */
    val nativeScreens: Map<String, (NativeScreenContext) -> View> = emptyMap(),
    /** Replaces or wraps bridge modules. */
    val configureModules: (NativeModuleSet) -> Unit = {},
    /** The app's own bridge modules. */
    val extensions: (Shell) -> List<NativeExtension> = { emptyList() },
    val onMetric: ((ShellMetric) -> Unit)? = null,
    /** Sends speed and errors in production. Nothing is sent without it, or from a dev server. */
    val telemetry: TelemetryConfiguration? = null,
)
