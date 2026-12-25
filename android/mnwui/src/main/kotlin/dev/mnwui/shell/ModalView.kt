package dev.mnwui.shell

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import androidx.coordinatorlayout.widget.CoordinatorLayout
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDragHandleView
import com.google.android.material.shape.MaterialShapeDrawable
import com.google.android.material.shape.ShapeAppearanceModel
import dev.mnwui.contract.ScreenOptions
import dev.mnwui.contract.SheetDetent
import kotlinx.coroutines.launch

/** A stack over the others: full screen for `modal`, a Material bottom sheet for `sheet`. */
@SuppressLint("ViewConstructor")
internal class ModalView(context: Context, private val shell: Shell, val stack: ScreenStack, private val isSheet: Boolean) : CoordinatorLayout(context) {
    private val scrim = View(context).apply {
        setBackgroundColor(Color.BLACK)
        alpha = 0f
        setOnClickListener { requestClose() }
    }
    private val container = SheetContainer(context)
    private val behavior = if (isSheet) BottomSheetBehavior<View>() else null
    private var isClosing = false

    init {
        stack.modal = this
        addView(scrim, LayoutParams(MATCH_PARENT, MATCH_PARENT))
        addView(container, LayoutParams(MATCH_PARENT, MATCH_PARENT).also { it.behavior = behavior })
        container.addView(stack, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    }

    suspend fun open(options: ScreenOptions, animated: Boolean) {
        if (behavior == null) {
            if (!animated) return
            container.translationY = shell.view.height.toFloat()
            container.awaitAnimation(ScreenStack.OPEN_MS) { it.translationY(0f) }
            return
        }
        val density = resources.displayMetrics.density
        val radius = 28 * density
        container.background = MaterialShapeDrawable(
            ShapeAppearanceModel.builder().setTopLeftCornerSize(radius).setTopRightCornerSize(radius).build(),
        )
        container.clipToOutline = true
        val detents = options.sheetDetents ?: listOf(SheetDetent.Large)
        if (options.sheetGrabber ?: (detents.size > 1)) {
            val handle = BottomSheetDragHandleView(context)
            container.addView(handle, FrameLayout.LayoutParams(MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT))
        }
        val hasMedium = SheetDetent.Medium in detents
        behavior.isHideable = true
        behavior.isFitToContents = false
        behavior.expandedOffset = (56 * density).toInt()
        behavior.peekHeight = shell.view.height / 2
        behavior.skipCollapsed = !hasMedium
        val opened = if (hasMedium) BottomSheetBehavior.STATE_COLLAPSED else BottomSheetBehavior.STATE_EXPANDED
        behavior.state = if (animated) BottomSheetBehavior.STATE_HIDDEN else opened
        behavior.addBottomSheetCallback(object : BottomSheetBehavior.BottomSheetCallback() {
            override fun onSlide(sheet: View, offset: Float) = Unit
            override fun onStateChanged(sheet: View, state: Int) {
                // A half-expanded stop between the two detents is not part of the contract.
                if (state == BottomSheetBehavior.STATE_HALF_EXPANDED) behavior.state = opened
                if (state == BottomSheetBehavior.STATE_HIDDEN && !isClosing) onSwipedAway()
            }
        })
        if (animated) {
            post { behavior.state = opened }
            scrim.awaitAnimation(ScreenStack.CLOSE_MS) { it.alpha(SCRIM_ALPHA) }
        } else {
            scrim.alpha = SCRIM_ALPHA
        }
        lockChanged()
    }

    private companion object {
        const val SCRIM_ALPHA = 0.32f
    }

    suspend fun close() {
        if (isClosing) return
        isClosing = true
        scrim.animate().alpha(0f).setDuration(ScreenStack.CLOSE_MS).start()
        container.awaitAnimation(ScreenStack.CLOSE_MS) { it.translationY(container.height.toFloat()) }
    }

    /** A guarded screen keeps the sheet from being swiped away. */
    fun lockChanged() {
        behavior?.isHideable = stack.entries.none { it.guarded }
    }

    private fun requestClose() = shell.requestDismiss(this)

    private fun onSwipedAway() {
        isClosing = true
        shell.scope.launch { shell.onModalGone(this@ModalView) }
    }

    /**
     * WebView is not a nested scrolling child, so the sheet would take every drag. It gets one
     * only when it is not fully open, or when the page is at its top and the finger moves down.
     */
    private inner class SheetContainer(context: Context) : FrameLayout(context) {
        private var startY = 0f
        private val slop = ViewConfiguration.get(context).scaledTouchSlop

        override fun dispatchTouchEvent(event: MotionEvent): Boolean {
            val behavior = behavior ?: return super.dispatchTouchEvent(event)
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startY = event.rawY
                    parent.requestDisallowInterceptTouchEvent(true)
                }
                MotionEvent.ACTION_MOVE -> {
                    val distance = event.rawY - startY
                    val webView = (stack.top as? WebScreen)?.webView?.webView
                    val atTop = webView?.canScrollVertically(-1) != true
                    val expanded = behavior.state == BottomSheetBehavior.STATE_EXPANDED
                    if (kotlin.math.abs(distance) > slop) {
                        parent.requestDisallowInterceptTouchEvent(!(atTop && (distance > 0 || !expanded)))
                    }
                }
            }
            return super.dispatchTouchEvent(event)
        }
    }
}
