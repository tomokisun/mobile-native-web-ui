package dev.mnwui.web

import android.annotation.SuppressLint
import android.content.Context
import android.view.accessibility.AccessibilityNodeProvider
import android.webkit.WebView

/** Tells when TalkBack, or any other accessibility client, reads the page. */
@SuppressLint("ViewConstructor")
internal class PageWebView(context: Context) : WebView(context) {
    var onRead: (() -> Unit)? = null

    override fun getAccessibilityNodeProvider(): AccessibilityNodeProvider? =
        super.getAccessibilityNodeProvider()?.also { onRead?.invoke() }
}
