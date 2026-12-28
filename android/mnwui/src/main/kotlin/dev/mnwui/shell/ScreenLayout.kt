package dev.mnwui.shell

import android.animation.ObjectAnimator
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.Drawable
import android.text.SpannableString
import android.text.Spanned
import android.text.TextUtils
import android.text.style.ForegroundColorSpan
import android.util.Size
import android.util.TypedValue
import android.view.Gravity
import android.view.Menu
import android.view.MenuItem
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.widget.PopupMenu
import androidx.appcompat.widget.Toolbar
import androidx.core.graphics.ColorUtils
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.children
import androidx.core.view.isVisible
import androidx.core.view.updateLayoutParams
import com.google.android.material.appbar.AppBarLayout
import com.google.android.material.appbar.MaterialToolbar
import com.google.android.material.button.MaterialButton
import com.google.android.material.color.MaterialColors
import dev.mnwui.R
import dev.mnwui.contract.BarButton
import dev.mnwui.contract.BarButtonStyle
import dev.mnwui.contract.ScreenOptions
import androidx.appcompat.R as AppCompatR
import com.google.android.material.R as MaterialR
import dev.mnwui.contract.MenuItem as BridgeMenuItem

/** The app bar and the body under it, shared by web and native screens. */
internal class ScreenLayout(context: Context, private val colors: ShellColors?) : LinearLayout(context) {
    enum class Navigation { None, Back, Close }

    val body = FrameLayout(context)
    /** What is behind the page. */
    var color = Color.TRANSPARENT
        private set
    private val toolbar = MaterialToolbar(context)
    private val appBar = AppBarLayout(context).apply {
        isLiftOnScroll = true
        addView(toolbar, AppBarLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    }
    private val title = TextView(context).apply {
        setTextAppearance(MaterialR.style.TextAppearance_Material3_HeadlineMedium)
        setTextColor(colors?.onSurface ?: MaterialColors.getColor(this, MaterialR.attr.colorOnSurface))
        gravity = Gravity.BOTTOM or Gravity.START
        setPaddingRelative(dp(16), 0, dp(16), dp(20))
        isSingleLine = true
        ellipsize = TextUtils.TruncateAt.END
        isVisible = false
        ViewCompat.setAccessibilityHeading(this, true)
    }
    private val titleMargin = toolbar.titleMarginStart
    private var options = ScreenOptions()
    private var scrolled = 0
    private val leftViews = mutableListOf<View>()

    /**
     * Height of the large title under the app bar. The web keeps this much room above its content
     * and the title scrolls away with it, so nothing is laid out again while scrolling.
     */
    var topInset = 0
        private set
    var onTopInsetChanged: () -> Unit = {}
    var onButton: (id: String, menuItemId: String?) -> Unit = { _, _ -> }
    var onNavigate: () -> Unit = {}

    /** True when a tab bar below the screen already covers the system bar. */
    var bottomIsCovered = false

    /** True when a navigation rail beside the screen already covers the system bar and the cutout there. */
    var startIsCovered = false

    /** Keeps the body out from under the system bars, for content that cannot tell where they are. */
    var keepsBodyClear = false

    /** In a split stack the other pane is on this side, so what is at the edge of the window there does not concern this one. */
    var hasPaneBefore = false
    var hasPaneAfter = false

    init {
        orientation = VERTICAL
        colors?.let {
            appBar.setBackgroundColor(it.surface)
            toolbar.setTitleTextColor(it.onSurface)
            toolbar.setNavigationIconTint(it.onSurface)
        }
        // Screens overlap during transitions; taps must not reach the one below.
        isClickable = true
        addView(appBar, LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        val content = FrameLayout(context)
        content.addView(body, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        content.addView(title, FrameLayout.LayoutParams(MATCH_PARENT, 0))
        addView(content, LayoutParams(MATCH_PARENT, 0, 1f))
        // The title lies over the page, and TalkBack would read it somewhere in between.
        body.id = View.generateViewId()
        title.accessibilityTraversalBefore = body.id
        toolbar.setNavigationOnClickListener { onNavigate() }
        ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets -> applyInsets(insets) }
    }

    /** Bars pad the app bar and the keyboard shrinks the body; what is left reaches the web as `safe-area-inset-*`. */
    private fun applyInsets(insets: WindowInsetsCompat): WindowInsetsCompat {
        val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
        val isRtl = layoutDirection == View.LAYOUT_DIRECTION_RTL
        val hasStart = !startIsCovered && !hasPaneBefore
        val hasEnd = !hasPaneAfter
        val left = if (if (isRtl) hasEnd else hasStart) bars.left else 0
        val right = if (if (isRtl) hasStart else hasEnd) bars.right else 0
        appBar.setPadding(left, bars.top, right, 0)
        val covered = if (bottomIsCovered) bars.bottom else 0
        val uncovered = Insets.of(left, if (appBar.isVisible) 0 else bars.top, right, if (bottomIsCovered || keyboard.bottom > 0) 0 else bars.bottom)
        val padding = if (keepsBodyClear) uncovered else Insets.NONE
        val rest = if (keepsBodyClear) Insets.NONE else uncovered
        body.setPadding(padding.left, padding.top, padding.right, maxOf(padding.bottom, keyboard.bottom - covered))
        return WindowInsetsCompat.Builder(insets)
            .setInsets(WindowInsetsCompat.Type.systemBars(), rest)
            .setInsets(WindowInsetsCompat.Type.displayCutout(), Insets.NONE)
            .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
            .build()
    }

    /** The size of the body, or null before it has one. */
    fun bodySize(): Size? = sizeOf(body.width, body.height)

    /** The size the body will have in a space of this size, before the screen is in it. */
    fun bodySize(width: Int, height: Int, insets: WindowInsetsCompat): Size? {
        applyInsets(WindowInsetsCompat.Builder(insets).setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).build())
        measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
        return sizeOf(body.measuredWidth, body.measuredHeight)
    }

    private fun sizeOf(width: Int, height: Int) =
        Size(width - body.paddingLeft - body.paddingRight, height - body.paddingTop - body.paddingBottom).takeIf { it.width > 0 && it.height > 0 }

    /** Set while the screen slides away. The screen it uncovers gets the taps. */
    var letsTouchesThrough = false

    override fun dispatchTouchEvent(event: MotionEvent): Boolean =
        if (letsTouchesThrough && event.actionMasked == MotionEvent.ACTION_DOWN) false else super.dispatchTouchEvent(event)

    /** Follows the web's scroll position, in pixels. */
    fun onScroll(y: Int) {
        scrolled = y
        val collapsed = y >= topInset
        title.translationY = -minOf(y, topInset).toFloat()
        title.isVisible = topInset > 0 && !collapsed
        val shown = if (collapsed) options.title else null
        if (toolbar.title?.toString() != shown) {
            toolbar.title = shown
            toolbar.children.filter { it is TextView && it !is Button }.forEach { ViewCompat.setAccessibilityHeading(it, true) }
        }
        lift(y > topInset)
    }

    private fun lift(isLifted: Boolean) {
        val changes = isLifted != appBar.isLifted
        appBar.isLifted = isLifted
        // The bar only knows how to fade between the colours of the app's theme.
        if (changes && colors != null) {
            val (from, to) = if (isLifted) colors.surface to colors.surfaceContainer else colors.surfaceContainer to colors.surface
            ObjectAnimator.ofArgb(appBar, "backgroundColor", from, to).setDuration(LIFT_MS).start()
        }
    }

    private fun applyTitle() {
        title.text = options.title
        val line = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 36f, resources.displayMetrics).toInt()
        val inset = if (options.largeTitle == true && options.headerShown != false) maxOf(dp(88), line + dp(28)) else 0
        if (inset != topInset) {
            topInset = inset
            title.updateLayoutParams { height = inset }
            onTopInsetChanged()
        }
        onScroll(scrolled)
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    fun apply(options: ScreenOptions, navigation: Navigation) {
        this.options = options
        applyTitle()
        val headerShown = options.headerShown != false
        if (appBar.isVisible != headerShown) {
            appBar.isVisible = headerShown
            requestApplyInsets()
        }
        applyNavigation(options.leftButtons.orEmpty(), navigation)
        toolbar.menu.clear()
        // The first right button is the innermost one, as on iOS.
        options.rightButtons?.forEachIndexed { index, button -> addButton(button, index) }
        color = background(options)
        setBackgroundColor(color)
    }

    private fun applyNavigation(buttons: List<BarButton>, navigation: Navigation) {
        leftViews.forEach(toolbar::removeView)
        leftViews.clear()
        if (buttons.isNotEmpty()) {
            toolbar.navigationIcon = null
            buttons.forEach { button ->
                val view = leftButton(button)
                leftViews += view
                toolbar.addView(view, Toolbar.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.START or Gravity.CENTER_VERTICAL))
            }
            return
        }
        val (icon, label) = when (navigation) {
            Navigation.None -> 0 to 0
            Navigation.Back -> R.drawable.mnwui_back to R.string.mnwui_back
            Navigation.Close -> R.drawable.mnwui_close to R.string.mnwui_close
        }
        if (icon == 0) toolbar.navigationIcon = null else toolbar.setNavigationIcon(icon)
        // The button already keeps the distance that Material asks for.
        toolbar.titleMarginStart = if (icon == 0) titleMargin else 0
        toolbar.setNavigationIconTint(MaterialColors.getColor(toolbar, MaterialR.attr.colorOnSurface))
        if (label == 0) toolbar.navigationContentDescription = null else toolbar.setNavigationContentDescription(label)
        toolbar.setNavigationOnClickListener { onNavigate() }
    }

    private fun leftButton(button: BarButton): View {
        val image = Icons.find(context, button.androidIcon, button.systemIcon)
        val look = if (image == null) AppCompatR.attr.borderlessButtonStyle else MaterialR.attr.materialIconButtonStyle
        return MaterialButton(context, null, look).apply {
            if (image == null) text = button.title ?: button.accessibilityLabel ?: button.id
            icon = image
            contentDescription = button.accessibilityLabel ?: button.title
            isEnabled = button.disabled != true
            if (colors != null) {
                setTextColor(withDisabled(colors.primary))
                iconTint = withDisabled(colors.onSurfaceVariant)
            }
            if (button.style == BarButtonStyle.Destructive) {
                val color = MaterialColors.getColor(this, AppCompatR.attr.colorError)
                setTextColor(color)
                iconTint = ColorStateList.valueOf(color)
            }
            setOnClickListener { view ->
                val children = button.menu ?: return@setOnClickListener onButton(button.id, null)
                PopupMenu(context, view).apply {
                    children.forEach { child -> fillItem(menu.add(child.title), button, child) }
                    show()
                }
            }
        }
    }

    private fun fillItem(item: MenuItem, button: BarButton, child: BridgeMenuItem) {
        item.title = child.menuTitle(this)
        item.icon = Icons.find(context, null, child.systemIcon)
        item.isEnabled = child.disabled != true
        item.isCheckable = child.checked != null
        item.isChecked = child.checked == true
        item.setOnMenuItemClickListener {
            onButton(button.id, child.id)
            true
        }
    }

    private fun addButton(button: BarButton, order: Int) {
        val title = button.title ?: button.accessibilityLabel ?: button.id
        val icon: Drawable? = Icons.find(context, button.androidIcon, button.systemIcon)
        val children = button.menu
        val item = if (children == null) {
            toolbar.menu.add(Menu.NONE, View.generateViewId(), order, title).setOnMenuItemClickListener {
                onButton(button.id, null)
                true
            }
        } else {
            val submenu = toolbar.menu.addSubMenu(Menu.NONE, View.generateViewId(), order, title)
            children.forEachIndexed { index, child ->
                fillItem(submenu.add(Menu.NONE, View.generateViewId(), index, child.title), button, child)
            }
            submenu.item
        }
        item.icon = icon
        item.contentDescription = button.accessibilityLabel ?: title
        item.isEnabled = button.disabled != true
        item.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
        if (colors != null && button.style != BarButtonStyle.Destructive) {
            icon?.mutate()?.setTintList(withDisabled(colors.onSurfaceVariant))
            if (icon == null && button.disabled != true) {
                item.title = SpannableString(title).apply { setSpan(ForegroundColorSpan(colors.primary), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
            }
        }
        if (button.style == BarButtonStyle.Destructive) {
            icon?.setTint(MaterialColors.getColor(this, AppCompatR.attr.colorError))
        }
    }

    private fun withDisabled(color: Int) =
        ColorStateList(arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()), intArrayOf(ColorUtils.setAlphaComponent(color, 0x61), color))

    private fun background(options: ScreenOptions): Int {
        val night = context.isNight
        val hex = if (night) options.backgroundColorDark ?: options.backgroundColor else options.backgroundColor ?: options.backgroundColorDark
        return hex?.let { runCatching { Color.parseColor(it) }.getOrNull() } ?: colors?.background
            ?: MaterialColors.getColor(this, android.R.attr.colorBackground)
    }
}

private const val LIFT_MS = 150L

/** Popup menus have no style for destructive items, so the title carries the colour. */
internal fun BridgeMenuItem.menuTitle(view: View): CharSequence {
    if (destructive != true) return title
    val color = ForegroundColorSpan(MaterialColors.getColor(view, AppCompatR.attr.colorError))
    return SpannableString(title).apply { setSpan(color, 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
}
