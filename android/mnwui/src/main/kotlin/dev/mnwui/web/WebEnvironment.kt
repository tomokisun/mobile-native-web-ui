package dev.mnwui.web

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebView.HitTestResult
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import dev.mnwui.contract.BridgeException
import dev.mnwui.contract.Manifest
import dev.mnwui.contract.PlatformName
import dev.mnwui.contract.ShellInfo
import dev.mnwui.contract.ShellLanguage
import dev.mnwui.core.partOf
import dev.mnwui.shell.Metrics
import dev.mnwui.shell.Shell
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FilterInputStream
import java.io.InputStream
import java.util.UUID

/** Whether the app is a debug build. The SDK itself is always a release build when it comes from Maven. */
internal val Context.isDebuggable: Boolean
    get() = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

/** What every WebView of the shell shares: origin, assets, handshake and metrics. */
internal class WebEnvironment(
    private val context: Context,
    webAssets: String,
    /** A downloaded bundle that replaces the one in the assets. */
    webDirectory: File?,
    devServer: String?,
    language: ShellLanguage?,
    val metrics: Metrics,
) {
    companion object {
        const val FILES_PATH = "/__mnwui/files/"
        private const val HOST = "app.mnwui.invalid"
        const val TOO_OLD = "webview_too_old"
        /** The one Android 13 was released with, and the oldest the tests run on. packages/vite builds for it. */
        private const val MIN_CHROMIUM = 109
        private val CHROMIUM = Regex("Chrome/(\\d+)")
        private var isNewEnough = false

        /** Where Google Play has the update. Android has no WebView at all while the user has it disabled. */
        fun updatePage(context: Context): Uri =
            Uri.parse("market://details?id=${WebViewCompat.getCurrentWebViewPackage(context)?.packageName ?: "com.google.android.webview"}")
    }

    val isDevServer = devServer != null
    /** The routes changed on the dev server. */
    var onManifest: ((Manifest) -> Unit)? = null
    val origin: String = devServer?.trimEnd('/') ?: "https://$HOST"
    val entry = "$origin/"
    val filesDirectory = File(context.cacheDir, "mnwui-files").apply {
        deleteRecursively()
        mkdirs()
    }

    /**
     * Whether a page beside an app bar learns how far the system bars cover it, as `safe-area-inset-*`.
     * https://developer.android.com/develop/ui/views/layout/webapps/understand-window-insets
     */
    val pagesKnowInsets: Boolean by lazy {
        // On Android 10 the WebView gets the insets too, but its pages hear of none.
        if (Build.VERSION.SDK_INT < 30) return@lazy false
        val version = WebViewCompat.getCurrentWebViewPackage(context)?.versionName
        (version?.substringBefore('.')?.toIntOrNull() ?: 0) >= 144
    }

    // The bundle sits at the root of the origin, so `/` and `/assets/…` resolve like on a server.
    private val bundle: (String) -> WebResourceResponse? = run {
        if (webDirectory != null) return@run WebViewAssetLoader.InternalStoragePathHandler(context, webDirectory)::handle
        val assets = WebViewAssetLoader.AssetsPathHandler(context)
        ({ path -> assets.handle("$webAssets/$path") })
    }
    private val loader = WebViewAssetLoader.Builder()
        .setDomain(Uri.parse(origin).authority!!)
        .setHttpAllowed(isDevServer)
        .addPathHandler(FILES_PATH, WebViewAssetLoader.InternalStoragePathHandler(context, filesDirectory))
        .apply { if (!isDevServer) addPathHandler("/") { path -> bundle(path.ifEmpty { "index.html" }) } }
        .build()

    /** Set before the first WebView is made. */
    lateinit var capabilities: Map<String, Int>
    private val handshake: String by lazy {
        val packageInfo = context.packageManager.getPackageInfo(context.packageName, 0)
        val info = ShellInfo(PlatformName.Android, Shell.VERSION, packageInfo.versionName ?: "0", Build.VERSION.RELEASE, JSONObject(capabilities), language)
        "window.__MNWUI_SHELL__ = ${info.toJson()};"
    }

    fun intercept(request: WebResourceRequest): WebResourceResponse? {
        // `shouldOverrideUrlLoading` never hears of a form that posts. Without content the page stays as it is.
        if (request.isForMainFrame && !request.url.toString().startsWith(entry)) {
            return WebResourceResponse(null, null, 204, "No Content", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
        val response = loader.shouldInterceptRequest(request.url) ?: return null
        val range = request.requestHeaders.entries.firstOrNull { it.key.equals("Range", ignoreCase = true) }?.value ?: return response
        // Players read media in parts. The streams are files and assets, which know their length.
        val data = response.data ?: return response
        val length = data.available().toLong()
        val part = partOf(range, length) ?: return response
        var skipped = 0L
        while (skipped < part.first) skipped += data.skip(part.first - skipped).takeIf { it > 0 } ?: return loader.shouldInterceptRequest(request.url)
        val size = part.last - part.first + 1
        return WebResourceResponse(
            response.mimeType, response.encoding, 206, "Partial Content",
            mapOf("Accept-Ranges" to "bytes", "Content-Range" to "bytes ${part.first}-${part.last}/$length", "Content-Length" to "$size"),
            LimitedStream(data, size),
        )
    }

    fun newFile(extension: String): File = File(filesDirectory, "${UUID.randomUUID()}.$extension")

    fun urlOf(file: File): String = FILES_PATH + file.name

    /**
     * What is missing for a page to run, or null. The WebView is an app of its own: on a phone that never
     * got updates it is as old as the phone. Android ends this app when the WebView is updated.
     */
    fun webViewProblem(): String? {
        if (isNewEnough) return null
        val current = WebViewCompat.getCurrentWebViewPackage(context) ?: return "there is no WebView"
        val name = "${current.packageName} ${current.versionName}"
        // Makers number their WebViews in their own way, but all of them tell pages the version of Chromium.
        val chromium = CHROMIUM.find(WebSettings.getDefaultUserAgent(context))?.groupValues?.get(1)?.toInt()
        if (chromium != null && chromium < MIN_CHROMIUM) return "$name is Chromium $chromium, and $MIN_CHROMIUM is needed"
        val missing = listOf(WebViewFeature.WEB_MESSAGE_LISTENER, WebViewFeature.DOCUMENT_START_SCRIPT)
            .firstOrNull { !WebViewFeature.isFeatureSupported(it) }
        if (missing != null) return "$name has no $missing"
        isNewEnough = true
        return null
    }

    /** The file behind a URL from [urlOf], as the page sees it: with or without the origin. */
    fun fileOf(url: String): File? {
        val path = Uri.parse(url).path ?: return null
        val name = path.removePrefix(FILES_PATH)
        return File(filesDirectory, name).takeIf { path.startsWith(FILES_PATH) && '/' !in name && it.isFile }
    }

    /** The defaults from docs/architecture.md (AndroidのWebView設定). */
    @SuppressLint("SetJavaScriptEnabled")
    fun makeWebView(activity: Context, bridge: Bridge): PageWebView {
        webViewProblem()?.let { throw BridgeException(TOO_OLD, it) }
        WebView.setWebContentsDebuggingEnabled(activity.isDebuggable)
        val webView = PageWebView(activity)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            // Otherwise a page that gets the focus back jumps to its first link, unless a finger was the last to act.
            setNeedInitialFocus(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            // Follows the system font size.
            textZoom = (activity.resources.configuration.fontScale * 100).toInt()
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(webView.settings, false)
        }
        webView.setBackgroundColor(Color.TRANSPARENT)
        // No link or image menus; text fields and `.selectable` keep their own selection.
        webView.setOnLongClickListener { view ->
            when ((view as WebView).hitTestResult.type) {
                HitTestResult.SRC_ANCHOR_TYPE, HitTestResult.IMAGE_TYPE, HitTestResult.SRC_IMAGE_ANCHOR_TYPE -> true
                else -> false
            }
        }
        WebViewCompat.addWebMessageListener(webView, Bridge.OBJECT_NAME, setOf(origin), bridge)
        WebViewCompat.addDocumentStartJavaScript(webView, handshake, setOf(origin))
        return webView
    }
}

private class LimitedStream(source: InputStream, private var left: Long) : FilterInputStream(source) {
    override fun available() = minOf(left, super.available().toLong()).toInt()
    override fun markSupported() = false
    override fun read(): Int = if (left <= 0) -1 else super.read().also { if (it >= 0) left-- }
    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (left <= 0) return -1
        return super.read(buffer, offset, minOf(length.toLong(), left).toInt()).also { if (it > 0) left -= it }
    }
}
