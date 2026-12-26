package dev.mnwui.web

import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.accessibility.AccessibilityManager
import android.widget.FrameLayout

/**
 * A place for WebViews. One that leaves the window drops its drawn page and has to draw it again,
 * so it moves from host to host without leaving. While TalkBack or another accessibility client is
 * on it does leave, because the client then found the page empty now and then.
 */
internal class WebViewHost(context: Context) : FrameLayout(context) {
    private val accessibility = context.getSystemService(AccessibilityManager::class.java)

    /** Whether a WebView leaves the window on its way to another host. It may come back scrolled to the top. */
    val leavesWindow get() = accessibility.isEnabled

    fun host(webView: View) {
        val from = webView.parent
        if (from === this) return
        val params = LayoutParams(MATCH_PARENT, MATCH_PARENT)
        if (!leavesWindow && from is WebViewHost && from.isAttachedToWindow && isAttachedToWindow) {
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
