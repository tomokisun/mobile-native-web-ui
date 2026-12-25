package com.example.mnwui.poc

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/** Builds WebViews with the defaults from docs/architecture.md (AndroidのWebView設定). */
object WebViewFactory {
    const val ORIGIN = "https://appassets.androidplatform.net"
    const val ENTRY = "$ORIGIN/assets/web/index.html"

    private var assetLoader: WebViewAssetLoader? = null

    private fun loader(context: Context) = assetLoader ?: WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context.applicationContext))
        .build().also { assetLoader = it }

    /** Serves bundled assets. Subclass it for navigation and renderer callbacks. */
    open class Client(private val loader: WebViewAssetLoader) : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            loader.shouldInterceptRequest(request.url)
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun make(context: Context, bridge: Bridge, clientFactory: (WebViewAssetLoader) -> Client): WebView {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        val webView = WebView(context)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            builtInZoomControls = false
            // Follow the system font size setting.
            textZoom = (context.resources.configuration.fontScale * 100).toInt()
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(webView.settings, false)
        }
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.isHapticFeedbackEnabled = false
        // Suppress the link/image long-press menu; text fields keep their own selection handling.
        webView.setOnLongClickListener { v ->
            val type = (v as WebView).hitTestResult.type
            type == WebView.HitTestResult.SRC_ANCHOR_TYPE || type == WebView.HitTestResult.IMAGE_TYPE ||
                type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE
        }
        check(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) { "WebView too old for WebMessageListener" }
        WebViewCompat.addWebMessageListener(webView, Bridge.OBJECT_NAME, setOf(ORIGIN), bridge)
        webView.webViewClient = clientFactory(loader(context))
        return webView
    }
}
