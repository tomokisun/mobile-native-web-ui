package dev.mnwui.shell

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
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
        // It has no name to read. The close button and going back do the same.
        isFocusable = false
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private val container = FrameLayout(context)
    private val behavior = if (isSheet) SheetBehavior() else null
    var isClosing = false
        private set

    init {
        stack.modal = this
        addView(scrim, LayoutParams(MATCH_PARENT, MATCH_PARENT))
        addView(container, LayoutParams(MATCH_PARENT, MATCH_PARENT).also {
            it.behavior = behavior
            it.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        })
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
        behavior.expandedOffset = (EXPANDED_OFFSET_DP * density).toInt()
        behavior.maxWidth = (MAX_WIDTH_DP * density).toInt()
        fitMedium(shell.view.height)
        behavior.skipCollapsed = !hasMedium
        // How far a released sheet would glide decides whether it closes, as on iOS. The default hardly counts speed.
        behavior.hideFriction = HIDE_FRICTION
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

    /** Half the height, or more where that leaves no room for content, as on a phone on its side. */
    private fun fitMedium(height: Int) {
        val behavior = behavior ?: return
        if (height <= behavior.expandedOffset) return
        val density = resources.displayMetrics.density
        val medium = maxOf(height / 2, minOf((MIN_MEDIUM_DP * density).toInt(), height - behavior.expandedOffset))
        behavior.peekHeight = medium
        // Kept at the same place, because the contract has no stop between the two detents.
        behavior.halfExpandedRatio = medium.toFloat() / height
    }

    /** The device turned or folded, or its window changed size. */
    override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
        super.onSizeChanged(width, height, oldWidth, oldHeight)
        // Views cannot ask for another layout during one.
        if (oldHeight > 0 && height != oldHeight) post { fitMedium(height) }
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
     * WebView is not a nested scrolling child, so the sheet would take every drag on it. It gets
     * one only when it is not fully open, or when the page is at its top and the finger moves down.
     */
    private inner class SheetBehavior : BottomSheetBehavior<View>() {
        private var startY = 0f
        private var isOnPage = false

        override fun onInterceptTouchEvent(parent: CoordinatorLayout, child: View, event: MotionEvent): Boolean {
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                startY = event.y
                val page = (stack.top as? WebScreen)?.webView?.webView
                isOnPage = page != null && parent.isPointInChildBounds(page, event.x.toInt(), event.y.toInt())
            } else if (event.actionMasked == MotionEvent.ACTION_MOVE && isOnPage && !movesSheet(event.y - startY)) {
                return false
            }
            return super.onInterceptTouchEvent(parent, child, event)
        }

        private fun movesSheet(distance: Float): Boolean {
            val screen = stack.top as? WebScreen ?: return true
            if (screen.webView?.webView?.canScrollVertically(-1) == true) return false
            return state != STATE_EXPANDED || (distance > 0 && screen.options.pullToRefresh != true)
        }
    }

    private companion object {
        const val SCRIM_ALPHA = 0.32f
        const val HIDE_FRICTION = 0.5f
        const val EXPANDED_OFFSET_DP = 56
        const val MIN_MEDIUM_DP = 320
        /** The Material limit for sheets on wide screens. */
        const val MAX_WIDTH_DP = 640
    }
}
