package dev.mnwui.shell

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.drawable.Drawable
import androidx.appcompat.content.res.AppCompatResources
import dev.mnwui.R

/** Finds the drawable for a manifest icon: the app's own by name, or a stand-in for an SF Symbol. */
internal object Icons {
    // Variants such as `heart.fill` use the same drawable as `heart`.
    private val symbols = mapOf(
        "plus" to R.drawable.mnwui_add,
        "square.and.arrow.up" to R.drawable.mnwui_share,
        "ellipsis" to R.drawable.mnwui_more,
        "ellipsis.circle" to R.drawable.mnwui_more,
        "house" to R.drawable.mnwui_home,
        "gearshape" to R.drawable.mnwui_settings,
        "gear" to R.drawable.mnwui_settings,
        "magnifyingglass" to R.drawable.mnwui_search,
        "person" to R.drawable.mnwui_person,
        "person.circle" to R.drawable.mnwui_person,
        "person.crop.circle" to R.drawable.mnwui_person,
        "trash" to R.drawable.mnwui_delete,
        "pencil" to R.drawable.mnwui_edit,
        "square.and.pencil" to R.drawable.mnwui_edit,
        "heart" to R.drawable.mnwui_favorite,
        "star" to R.drawable.mnwui_star,
        "cart" to R.drawable.mnwui_cart,
        "bell" to R.drawable.mnwui_notifications,
        "checkmark" to R.drawable.mnwui_check,
        "list.bullet" to R.drawable.mnwui_list,
        "line.3.horizontal.decrease" to R.drawable.mnwui_filter,
        "line.3.horizontal.decrease.circle" to R.drawable.mnwui_filter,
        "info.circle" to R.drawable.mnwui_info,
        "camera" to R.drawable.mnwui_camera,
        "arrow.clockwise" to R.drawable.mnwui_refresh,
        "xmark" to R.drawable.mnwui_close,
        "chevron.left" to R.drawable.mnwui_back,
        "chevron.backward" to R.drawable.mnwui_back,
    )

    // The drawable name comes from the web bundle, so it cannot be a compile-time reference.
    @SuppressLint("DiscouragedApi")
    fun find(context: Context, androidIcon: String?, systemIcon: String?): Drawable? {
        val own = androidIcon?.let { context.resources.getIdentifier(it, "drawable", context.packageName) } ?: 0
        val id = if (own != 0) own else systemIcon?.removeSuffix(".fill")?.let(symbols::get) ?: return null
        return AppCompatResources.getDrawable(context, id)
    }
}
