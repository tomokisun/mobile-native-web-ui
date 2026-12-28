package dev.mnwui.web

import android.content.Context
import android.util.Size
import android.view.View
import android.view.ViewGroup
import android.view.ViewParent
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

    /** With a [size] the page is laid out at once, so what it draws next fits. */
    fun host(webView: View, size: Size? = null) {
        val from = webView.parent
        val params = LayoutParams(size?.width ?: MATCH_PARENT, size?.height ?: MATCH_PARENT)
        if (from !== this) {
            move(webView, from, params)
        } else if (webView.layoutParams.width != params.width || webView.layoutParams.height != params.height) {
            webView.layoutParams = params
        }
        if (size == null || (webView.width == size.width && webView.height == size.height) || width == 0) return
        webView.measure(MeasureSpec.makeMeasureSpec(size.width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(size.height, MeasureSpec.EXACTLY))
        webView.layout(0, 0, size.width, size.height)
    }

    private fun move(webView: View, from: ViewParent?, params: LayoutParams) {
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
