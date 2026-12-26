package dev.mnwui.web

import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout

/**
 * A place for WebViews. One that leaves the window drops its drawn page and has to draw it again,
 * so it moves from host to host without leaving.
 */
internal class WebViewHost(context: Context) : FrameLayout(context) {
    fun host(webView: View) {
        val from = webView.parent
        if (from === this) return
        val params = LayoutParams(MATCH_PARENT, MATCH_PARENT)
        if (from is WebViewHost && from.isAttachedToWindow && isAttachedToWindow) {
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
