package dev.mnwui.web

import android.annotation.SuppressLint
import android.content.Context
import android.view.accessibility.AccessibilityNodeProvider
import android.webkit.WebView

/** Tells when TalkBack, or any other accessibility client, reads the page, and when the page is laid out anew. */
@SuppressLint("ViewConstructor")
internal class PageWebView(context: Context) : WebView(context) {
    var onRead: (() -> Unit)? = null
    var onWidthChange: (() -> Unit)? = null

    override fun getAccessibilityNodeProvider(): AccessibilityNodeProvider? =
        super.getAccessibilityNodeProvider()?.also { onRead?.invoke() }

    override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
        super.onSizeChanged(width, height, oldWidth, oldHeight)
        if (oldWidth > 0 && width != oldWidth) onWidthChange?.invoke()
    }
}
