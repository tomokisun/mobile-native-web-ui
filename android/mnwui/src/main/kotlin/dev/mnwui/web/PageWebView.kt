package dev.mnwui.web

import android.annotation.SuppressLint
import android.content.Context
import android.view.accessibility.AccessibilityNodeProvider
import android.webkit.WebView

/** Tells when TalkBack, or any other accessibility client, reads the page. */
@SuppressLint("ViewConstructor")
internal class PageWebView(context: Context) : WebView(context) {
    override fun onTouchEvent(event: android.view.MotionEvent): Boolean {
        android.util.Log.i("LOSTTAP", "view action=${event.actionMasked} y=${event.y} held=${event.eventTime - event.downTime} late=${android.os.SystemClock.uptimeMillis() - event.eventTime}")
        return super.onTouchEvent(event)
    }

    var onRead: (() -> Unit)? = null

    override fun getAccessibilityNodeProvider(): AccessibilityNodeProvider? =
        super.getAccessibilityNodeProvider()?.also { onRead?.invoke() }
}
