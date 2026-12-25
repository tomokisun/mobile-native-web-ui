package dev.mnwui.modules

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.widget.TextViewCompat
import com.google.android.material.color.MaterialColors
import dev.mnwui.contract.MenuParams
import dev.mnwui.shell.Icons
import androidx.appcompat.R as AppCompatR
import com.google.android.material.R as MaterialR

/** The rows of an action sheet. */
@SuppressLint("ViewConstructor")
internal class ActionList(context: Context, params: MenuParams, onChoose: (String) -> Unit) : LinearLayout(context) {
    private val density = resources.displayMetrics.density

    init {
        orientation = VERTICAL
        setPadding(0, dp(12), 0, dp(12))
        listOfNotNull(
            params.title?.let { it to MaterialR.style.TextAppearance_Material3_TitleMedium },
            params.message?.let { it to MaterialR.style.TextAppearance_Material3_BodyMedium },
        ).forEach { (text, appearance) -> addView(label(text, appearance).apply { setPadding(dp(24), dp(4), dp(24), dp(8)) }) }

        for (item in params.items) {
            val color = MaterialColors.getColor(this, if (item.destructive == true) AppCompatR.attr.colorError else MaterialR.attr.colorOnSurface)
            val row = label(item.title, MaterialR.style.TextAppearance_Material3_BodyLarge).apply {
                setTextColor(color)
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(56)
                setPadding(dp(24), 0, dp(24), 0)
                compoundDrawablePadding = dp(16)
                setCompoundDrawablesRelativeWithIntrinsicBounds(Icons.find(context, null, item.systemIcon), null, null, null)
                TextViewCompat.setCompoundDrawableTintList(this, ColorStateList.valueOf(color))
                setBackgroundResource(TypedValue().also { context.theme.resolveAttribute(android.R.attr.selectableItemBackground, it, true) }.resourceId)
                isEnabled = item.disabled != true
                alpha = if (isEnabled) 1f else 0.38f
                setOnClickListener { onChoose(item.id) }
                accessibilityDelegate = ButtonRole
            }
            addView(row, LayoutParams(MATCH_PARENT, LayoutParams.WRAP_CONTENT))
        }
    }

    private fun dp(value: Int) = (value * density).toInt()

    private fun label(text: String, appearance: Int) = TextView(context).apply {
        this.text = text
        setTextAppearance(appearance)
    }

    private object ButtonRole : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: android.view.accessibility.AccessibilityNodeInfo) {
            super.onInitializeAccessibilityNodeInfo(host, info)
            info.className = android.widget.Button::class.java.name
        }
    }
}
