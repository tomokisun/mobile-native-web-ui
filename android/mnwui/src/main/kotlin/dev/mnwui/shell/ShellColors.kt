package dev.mnwui.shell

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import androidx.core.graphics.ColorUtils
import com.google.android.material.navigation.NavigationBarView
import com.google.android.material.navigationrail.NavigationRailView
import dev.mnwui.contract.ManifestTheme
import dev.mnwui.contract.ThemeAndroidColors

internal val Context.isNight: Boolean
    get() = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

/** The colours of the web's theme for the parts of the shell. */
internal class ShellColors(colors: ThemeAndroidColors) {
    val primary = Color.parseColor(colors.primary)
    val onPrimary = Color.parseColor(colors.onPrimary)
    val background = Color.parseColor(colors.background)
    val surface = Color.parseColor(colors.surface)
    val surfaceContainer = Color.parseColor(colors.surfaceContainer)
    val onSurface = Color.parseColor(colors.onSurface)
    val onSurfaceVariant = Color.parseColor(colors.onSurfaceVariant)
    val secondaryContainer = Color.parseColor(colors.secondaryContainer)
    val onSecondaryContainer = Color.parseColor(colors.onSecondaryContainer)

    fun applyTo(bar: NavigationBarView) {
        // Material gives a rail the colour of the page beside it.
        bar.setBackgroundColor(if (bar is NavigationRailView) surface else surfaceContainer)
        bar.itemIconTintList = selected(onSecondaryContainer)
        bar.itemTextColor = selected(onSurface)
        bar.itemActiveIndicatorColor = ColorStateList.valueOf(secondaryContainer)
        bar.itemRippleColor = ColorStateList.valueOf(ColorUtils.setAlphaComponent(primary, 0x1f))
    }

    private fun selected(color: Int) =
        ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(color, onSurfaceVariant))

    companion object {
        /** Null leaves the colours of the app's own theme. */
        fun of(context: Context, theme: ManifestTheme?): ShellColors? {
            val colors = theme?.android?.let { if (context.isNight) it.dark else it.light } ?: return null
            return runCatching { ShellColors(colors) }.getOrNull()
        }
    }
}
