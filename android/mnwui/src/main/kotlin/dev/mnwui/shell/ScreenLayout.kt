package dev.mnwui.shell

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.Drawable
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import com.google.android.material.appbar.AppBarLayout
import com.google.android.material.appbar.MaterialToolbar
import com.google.android.material.color.MaterialColors
import dev.mnwui.R
import dev.mnwui.contract.BarButton
import dev.mnwui.contract.BarButtonStyle
import dev.mnwui.contract.ScreenOptions
import androidx.appcompat.R as AppCompatR

/** The app bar and the body under it, shared by web and native screens. */
internal class ScreenLayout(context: Context) : LinearLayout(context) {
    enum class Navigation { None, Back, Close }

    val body = FrameLayout(context)
    private val toolbar = MaterialToolbar(context)
    private val appBar = AppBarLayout(context).apply {
        isLiftOnScroll = true
        addView(toolbar, AppBarLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    }
    var onButton: (id: String, menuItemId: String?) -> Unit = { _, _ -> }
    var onNavigate: () -> Unit = {}

    /** True when a tab bar below the screen already covers the system bar. */
    var bottomIsCovered = false

    init {
        orientation = VERTICAL
        // Screens overlap during transitions; taps must not reach the one below.
        isClickable = true
        addView(appBar, LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        addView(body, LayoutParams(MATCH_PARENT, 0, 1f))
        toolbar.setNavigationOnClickListener { onNavigate() }
        ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets -> applyInsets(insets) }
    }

    /** Bars pad the app bar and the keyboard shrinks the body; what is left reaches the web as `safe-area-inset-*`. */
    private fun applyInsets(insets: WindowInsetsCompat): WindowInsetsCompat {
        val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
        appBar.setPadding(bars.left, bars.top, bars.right, 0)
        val covered = if (bottomIsCovered) bars.bottom else 0
        body.setPadding(0, 0, 0, maxOf(0, keyboard.bottom - covered))
        val rest = Insets.of(bars.left, if (appBar.isVisible) 0 else bars.top, bars.right, if (bottomIsCovered || keyboard.bottom > 0) 0 else bars.bottom)
        return WindowInsetsCompat.Builder(insets)
            .setInsets(WindowInsetsCompat.Type.systemBars(), rest)
            .setInsets(WindowInsetsCompat.Type.displayCutout(), Insets.NONE)
            .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
            .build()
    }

    fun setLifted(lifted: Boolean) {
        appBar.isLifted = lifted
    }

    fun apply(options: ScreenOptions, navigation: Navigation) {
        toolbar.title = options.title
        // TalkBack announces the screen and starts from its top.
        ViewCompat.setAccessibilityPaneTitle(this, options.title)
        val headerShown = options.headerShown != false
        if (appBar.isVisible != headerShown) {
            appBar.isVisible = headerShown
            requestApplyInsets()
        }
        applyNavigation(options.leftButtons?.firstOrNull(), navigation)
        toolbar.menu.clear()
        // The first right button is the innermost one, as on iOS.
        options.rightButtons?.forEachIndexed { index, button -> addButton(button, index) }
        setBackgroundColor(background(options))
    }

    private fun applyNavigation(button: BarButton?, navigation: Navigation) {
        if (button != null) {
            toolbar.navigationIcon = Icons.find(context, button.androidIcon, button.systemIcon)
            toolbar.navigationContentDescription = button.accessibilityLabel ?: button.title
            toolbar.setNavigationOnClickListener { onButton(button.id, null) }
            return
        }
        val (icon, label) = when (navigation) {
            Navigation.None -> 0 to 0
            Navigation.Back -> R.drawable.mnwui_back to R.string.mnwui_back
            Navigation.Close -> R.drawable.mnwui_close to R.string.mnwui_close
        }
        if (icon == 0) toolbar.navigationIcon = null else toolbar.setNavigationIcon(icon)
        if (label == 0) toolbar.navigationContentDescription = null else toolbar.setNavigationContentDescription(label)
        toolbar.setNavigationOnClickListener { onNavigate() }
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
                submenu.add(Menu.NONE, View.generateViewId(), index, child.title).apply {
                    this.icon = Icons.find(context, null, child.systemIcon)
                    isEnabled = child.disabled != true
                    isCheckable = child.checked != null
                    isChecked = child.checked == true
                    setOnMenuItemClickListener {
                        onButton(button.id, child.id)
                        true
                    }
                }
            }
            submenu.item
        }
        item.icon = icon
        item.contentDescription = button.accessibilityLabel ?: title
        item.isEnabled = button.disabled != true
        item.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
        if (button.style == BarButtonStyle.Destructive) {
            icon?.setTint(MaterialColors.getColor(this, AppCompatR.attr.colorError))
        }
    }

    private fun background(options: ScreenOptions): Int {
        val night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        val hex = if (night) options.backgroundColorDark ?: options.backgroundColor else options.backgroundColor ?: options.backgroundColorDark
        return hex?.let { runCatching { Color.parseColor(it) }.getOrNull() } ?: MaterialColors.getColor(this, android.R.attr.colorBackground)
    }
}
