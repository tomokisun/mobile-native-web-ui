package dev.mnwui.shell

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Paint
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewOutlineProvider
import android.view.animation.PathInterpolator
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import androidx.activity.BackEventCompat
import androidx.core.view.ViewCompat
import androidx.core.view.isVisible
import com.google.android.material.color.MaterialColors
import dev.mnwui.contract.NativeEvent
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import com.google.android.material.R as MaterialR

/** A native stack of screens: one per tab, one per modal. */
internal class ScreenStack(context: Context, private val shell: Shell) : FrameLayout(context) {
    private val screens = mutableListOf<Screen>()
    val entries: List<Screen> get() = screens
    val top: Screen? get() = screens.lastOrNull()

    /** True while the next screen is being prepared; more taps are ignored until it is pushed. */
    var isOpening = false
    /** True while the top screen is being replaced; screens opened meanwhile wait for the new one. */
    var isReplacing = false

    /** When the last screen opened from here had arrived. */
    var openedAt = 0.0
    private var isAnimating = false
    /** The push under way. Going back waits for it. */
    private var opening: CompletableDeferred<Unit>? = null
    /** The pop under way. A push waits for it. */
    private var closing: CompletableDeferred<Unit>? = null

    /** The modal this stack is in, if any. */
    var modal: ModalView? = null

    /**
     * Shows the first screen in a pane of its own, beside the ones above it. All of them stay in
     * this one stack and only change their place in it, so a page never moves to another parent
     * and is not drawn again when a device folds.
     */
    var isSplit = false
        set(value) {
            if (field == value) return
            field = value
            // Only the line between the panes needs drawing.
            setWillNotDraw(!value)
            settle()
            requestLayout()
            if (isActive && screens.size > 1) screens.first().deliver(if (value) NativeEvent.ScreenAppear() else NativeEvent.ScreenDisappear())
        }

    /** Screens the user sees now, the one with the focus last. */
    val inView: List<Screen> get() = if (isSplit && screens.size > 1) listOf(screens.first(), screens.last()) else listOfNotNull(top)

    /** Beside a list, the first detail has nothing below it to go back to. */
    val canGoBack get() = screens.size > if (isSplit) 2 else 1

    /** Whether the user is looking at this stack; screens get their lifecycle events from it. */
    var isActive = false
        set(value) {
            if (field == value) return
            field = value
            if (value) {
                inView.forEach { it.deliver(NativeEvent.ScreenAppear()) }
                top?.deliver(NativeEvent.ScreenFocus())
            } else {
                top?.deliver(NativeEvent.ScreenBlur())
                inView.forEach { it.deliver(NativeEvent.ScreenDisappear()) }
            }
        }

    /** A modal on top takes the focus but leaves the screen in view. */
    var isCovered = false
        set(value) {
            if (field == value) return
            field = value
            if (isActive) top?.deliver(if (value) NativeEvent.ScreenBlur() else NativeEvent.ScreenFocus())
        }

    /** How far screens move while they come and go. Against the reading direction it is negative. */
    private val shift get() = 96 * density * if (layoutDirection == View.LAYOUT_DIRECTION_RTL) -1 else 1
    private val density = resources.displayMetrics.density
    private val line = Paint().apply { color = MaterialColors.getColor(this@ScreenStack, MaterialR.attr.colorOutlineVariant, Color.GRAY) }

    private fun paneWidth(width: Int) = (width * 0.38f).coerceIn(320 * density, 412 * density).toInt()

    /** The width of the screens above the first one, in a stack this wide. */
    fun detailWidth(width: Int) = if (isSplit) width - paneWidth(width) - density.toInt() else width

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val pane = if (isSplit) paneWidth(MeasureSpec.getSize(widthMeasureSpec)) else 0
        screens.forEachIndexed { index, screen ->
            val params = screen.layout.layoutParams as LayoutParams
            params.width = if (isSplit && index == 0) pane else MATCH_PARENT
            params.marginStart = if (isSplit && index > 0) pane + density.toInt() else 0
            // Android resolves the start only when the parameters are set.
            params.resolveLayoutDirection(layoutDirection)
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    /** The line between the panes. */
    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val x = if (layoutDirection == LAYOUT_DIRECTION_RTL) width - paneWidth(width) - density else paneWidth(width).toFloat()
        canvas.drawRect(x, 0f, x + density, height.toFloat(), line)
    }

    fun setInitial(initial: List<Screen>) {
        initial.forEach(::attach)
        settle()
    }

    private fun attach(screen: Screen) {
        screens += screen
        screen.stack = this
        screen.layout.onNavigate = { shell.onNavigateUp(screen) }
        screen.navigation = navigationAt(screens.lastIndex)
        placeInPane(screen, screens.lastIndex)
        addView(screen.layout, LayoutParams(MATCH_PARENT, MATCH_PARENT))
        (screen as? WebScreen)?.installWebView()
    }

    private fun navigationAt(index: Int) = when {
        index > (if (isSplit) 1 else 0) -> ScreenLayout.Navigation.Back
        modal != null -> ScreenLayout.Navigation.Close
        else -> ScreenLayout.Navigation.None
    }

    /** Tells the screen what is beside it. One that is about to be opened gets the next [index]. */
    fun placeInPane(screen: Screen, index: Int = screens.size) {
        screen.layout.hasPaneAfter = isSplit && index == 0
        screen.layout.hasPaneBefore = isSplit && index > 0
    }

    /** Returns once [screen] has arrived, if it is on its way in. */
    suspend fun awaitOpened(screen: Screen) {
        if (screen === top) opening?.await()
    }

    suspend fun push(screen: Screen) {
        closing?.await()
        val below = top
        attach(screen)
        shell.layoutChanged()
        // Going back during the animation must not leave the app.
        shell.backStateChanged()
        if (isActive) {
            below?.deliver(NativeEvent.ScreenBlur())
            screen.deliver(NativeEvent.ScreenAppear())
        }
        // The list beside a first detail stays where it is, and so in view.
        val isBeside = isSplit && screens.size == 2
        if (below != null && !isBeside) {
            screen.layout.translationX = shift
            screen.layout.alpha = 0f
            below.layout.animate().translationX(if (isSplit) 0f else -shift).setDuration(OPEN_MS).setInterpolator(EMPHASIZED).start()
            val opened = CompletableDeferred<Unit>().also { opening = it }
            try {
                animate(screen.layout, OPEN_MS) { it.translationX(0f).alpha(1f) }
            } finally {
                opening = null
                opened.complete(Unit)
            }
        }
        settle()
        if (isActive) {
            if (!isBeside) below?.deliver(NativeEvent.ScreenDisappear())
            screen.deliver(NativeEvent.ScreenFocus())
        }
    }

    /** Puts [screen] beside the list, in place of everything that was opened from it before. */
    suspend fun replaceDetails(screen: Screen) {
        opening?.await()
        closing?.await()
        if (screens.size < 2) return push(screen)
        val leaving = screens.drop(1)
        leaving.forEach { it.isLeaving = true }
        if (isActive) {
            leaving.last().deliver(NativeEvent.ScreenBlur())
            leaving.last().deliver(NativeEvent.ScreenDisappear())
        }
        screens.removeAll(leaving)
        attach(screen)
        shell.layoutChanged()
        passFocus(leaving.last().layout, screen)
        leaving.forEach { removeView(it.layout) }
        settle()
        if (isActive) {
            screen.deliver(NativeEvent.ScreenAppear())
            screen.deliver(NativeEvent.ScreenFocus())
        }
        shell.onClosed(leaving.reversed())
    }

    suspend fun pop() = popTo(screens.size - 2)

    suspend fun popToRoot() = popTo(0)

    /** Back to where the user cannot go back any further. */
    suspend fun popToStart() = popTo(if (isSplit) 1 else 0)

    private suspend fun popTo(index: Int) {
        opening?.await()
        if (index < 0 || index >= screens.lastIndex || isAnimating) return
        val leaving = screens.subList(index + 1, screens.size).toList()
        val last = leaving.last()
        leaving.forEach {
            it.isLeaving = true
            it.layout.letsTouchesThrough = true
        }
        val next = screens[index]
        next.layout.isVisible = true
        (next as? WebScreen)?.showPicture()
        // It gets the taps from now on, and a text field needs the focus to open the keyboard.
        next.layout.takesFocus = true
        (next as? WebScreen)?.installWebView()
        // Shows the tab bar if this screen has one. At the end, the page would change its size in view.
        shell.layoutChanged()
        // Screens in between would show through while the top one fades.
        leaving.dropLast(1).forEach { it.layout.isVisible = false }
        if (!isSplit && next.layout.translationX == 0f) next.layout.translationX = -shift
        val wasInView = isSplit && index == 0
        if (isActive) {
            last.deliver(NativeEvent.ScreenBlur())
            if (!wasInView) next.deliver(NativeEvent.ScreenAppear())
        }
        // The screens the user can go back to next are drawn while this one slides away.
        shell.drawEarly(screens.subList(0, index + 1))
        next.layout.animate().translationX(0f).setDuration(CLOSE_MS).setInterpolator(EMPHASIZED).start()
        val closed = CompletableDeferred<Unit>().also { closing = it }
        try {
            animate(last.layout, CLOSE_MS) { it.translationX(last.layout.translationX + shift).alpha(0f) }
        } finally {
            closing = null
            closed.complete(Unit)
        }
        screens.removeAll(leaving)
        passFocus(last.layout, next)
        leaving.forEach { removeView(it.layout) }
        settle()
        if (isActive) next.deliver(NativeEvent.ScreenFocus())
        shell.onClosed(leaving.reversed())
    }

    fun replaceTop(next: Screen) {
        val old = screens.removeAt(screens.lastIndex)
        attach(next)
        shell.layoutChanged()
        passFocus(old.layout, next)
        removeView(old.layout)
        old.close()
        settle()
        if (isActive) {
            next.deliver(NativeEvent.ScreenAppear())
            next.deliver(NativeEvent.ScreenFocus())
        }
    }

    private fun settle() {
        screens.forEachIndexed { index, screen ->
            val covered = screen !in inView
            navigationAt(index).let { if (screen.navigation != it) screen.navigation = it }
            placeInPane(screen, index)
            screen.layout.apply {
                // The screen below stays drawn so the back gesture shows it at once.
                isVisible = !covered || index >= screens.size - 2
                translationX = 0f
                alpha = 1f
                resetPreview(this)
                keepScreenOn = screen.keepsAwake && !covered
                importantForAccessibility =
                    if (covered) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                takesFocus = !covered
            }
        }
        top?.let { shown -> screens.filter { it !in inView }.forEach { passFocus(it.layout, shown) } }
        (screens.takeLast(2) + inView).distinct().forEach { (it as? WebScreen)?.installWebView() }
        // TalkBack announces the new screen and moves its focus to the top.
        top?.let { ViewCompat.setAccessibilityPaneTitle(it.layout, it.options.title) }
        shell.stackChanged()
    }

    fun optionsChanged(screen: Screen) {
        if (screen !== top) return
        ViewCompat.setAccessibilityPaneTitle(screen.layout, screen.options.title)
        shell.layoutChanged()
    }

    fun backStateChanged() = shell.backStateChanged()

    // region Predictive back

    /** Follows the gesture with the Material preview: the top screen shrinks and the one below comes in. */
    fun previewBack(event: BackEventCompat) {
        if (!canGoBack || isAnimating) return
        val layout = screens.last().layout
        val direction = if (event.swipeEdge == BackEventCompat.EDGE_LEFT) 1 else -1
        val scale = 1 - 0.1f * event.progress
        layout.scaleX = scale
        layout.scaleY = scale
        layout.translationX = direction * event.progress * (width * 0.05f - 8 * density).coerceAtLeast(0f)
        layout.outlineProvider = RoundedOutline(event.progress * 28 * density)
        layout.clipToOutline = true
        if (!isSplit) screens[screens.size - 2].layout.translationX = -shift * (1 - event.progress)
    }

    fun cancelPreview() {
        if (screens.size < 2) return
        val layout = screens.last().layout
        layout.animate().translationX(0f).scaleX(1f).scaleY(1f).setDuration(CLOSE_MS).withEndAction { resetPreview(layout) }.start()
        screens[screens.size - 2].layout.animate().translationX(0f).setDuration(CLOSE_MS).start()
    }

    private fun resetPreview(layout: View) {
        layout.scaleX = 1f
        layout.scaleY = 1f
        layout.clipToOutline = false
        layout.outlineProvider = ViewOutlineProvider.BACKGROUND
    }

    private class RoundedOutline(private val radius: Float) : ViewOutlineProvider() {
        override fun getOutline(view: View, outline: Outline) = outline.setRoundRect(0, 0, view.width, view.height, radius)
    }

    // endregion

    private suspend fun animate(view: View, duration: Long, configure: (android.view.ViewPropertyAnimator) -> android.view.ViewPropertyAnimator) {
        isAnimating = true
        try {
            view.awaitAnimation(duration, configure)
        } finally {
            isAnimating = false
        }
    }

    companion object {
        const val OPEN_MS = 400L
        const val CLOSE_MS = 250L
        val EMPHASIZED = PathInterpolator(0.05f, 0.7f, 0.1f, 1f)
    }
}

/** A covered view stays in the window, where the keys of a keyboard would still reach it. */
internal var ViewGroup.takesFocus: Boolean
    get() = descendantFocusability != ViewGroup.FOCUS_BLOCK_DESCENDANTS
    set(value) { descendantFocusability = if (value) ViewGroup.FOCUS_AFTER_DESCENDANTS else ViewGroup.FOCUS_BLOCK_DESCENDANTS }

/** The focus goes on to [to] when it was in [from], which is covered or about to go away. */
internal fun passFocus(from: View, to: Screen) {
    if (!from.hasFocus()) return
    from.closeKeyboard()
    if (!to.takeFocus()) from.clearFocus()
}

/** For a view that hands the focus on. Android closes the keyboard only when the focus goes nowhere. */
internal fun View.closeKeyboard() {
    context.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0)
}

internal fun Screen.takeFocus(): Boolean {
    layout.takesFocus = true
    return layout.body.requestFocus()
}

internal suspend fun View.awaitAnimation(duration: Long, configure: (android.view.ViewPropertyAnimator) -> android.view.ViewPropertyAnimator) =
    suspendCancellableCoroutine { continuation ->
        val animator = configure(animate()).setDuration(duration).setInterpolator(ScreenStack.EMPHASIZED)
        // Runs when the animation is cancelled too, unlike withEndAction.
        animator.setListener(object : android.animation.AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: android.animation.Animator) {
                animator.setListener(null)
                if (continuation.isActive) continuation.resume(Unit)
            }
        })
        animator.start()
    }
