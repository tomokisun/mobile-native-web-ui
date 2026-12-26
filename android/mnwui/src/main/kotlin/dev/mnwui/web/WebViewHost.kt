package dev.mnwui.web

import android.content.Context
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout

/**
 * A place for WebViews. One that leaves the window drops its drawn page and has to draw it again,
 * so it moves from host to host without leaving. Once TalkBack has read the page it does leave:
 * that makes Chromium build the accessibility tree anew, and an old one can lack what was drawn since.
 */
internal class WebViewHost(context: Context) : FrameLayout(context) {
    fun host(page: ScreenWebView) {
        val webView = page.webView
        val from = webView.parent
        if (from === this && !page.isRead) return
        val params = LayoutParams(MATCH_PARENT, MATCH_PARENT)
        if (!page.isRead && from is WebViewHost && from.isAttachedToWindow && isAttachedToWindow) {
            from.detachViewFromParent(webView)
            attachViewToParent(webView, -1, params)
            webView.requestLayout()
            from.invalidate()
            invalidate()
        } else {
            (from as? ViewGroup)?.removeView(webView)
            addView(webView, params)
        }
    }
}
