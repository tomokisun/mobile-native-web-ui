package dev.mnwui.shell

import android.content.Context
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import dev.mnwui.contract.NativeEvent
import dev.mnwui.contract.Presentation
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.ScreenOptions
import kotlinx.coroutines.sync.Mutex
import org.json.JSONObject

/** One entry on a native stack. */
internal abstract class Screen(
    context: Context,
    colors: ShellColors?,
    override val id: String,
    override val url: String,
    override val route: String,
    val presentation: Presentation,
    /** The screen that receives the result when this one closes. */
    val openerId: String?,
    private val staticOptions: ScreenOptions,
) : ScreenHandle, MetricSource {
    val layout = ScreenLayout(context, colors)
    var stack: ScreenStack? = null
    /** Held by the first of the page's calls that wait for the screen to be on its stack. */
    val placing = Mutex()
    var result: Any? = null

    /** Set once the closing animation starts. */
    var isLeaving = false
    var guarded = false
        set(value) {
            field = value
            stack?.backStateChanged()
        }
    /** Android looks at this only while the view is visible, so other tabs and closed screens do not count. */
    var keepsAwake = false
        set(value) {
            field = value
            layout.keepScreenOn = value && stack?.inView.let { it.isNullOrEmpty() || this in it }
        }
    var navigation = ScreenLayout.Navigation.None
        set(value) {
            field = value
            layout.apply(options, value)
        }
    private var dynamicOptions: ScreenOptions? = null

    abstract val phase: ScreenPhase

    val options: ScreenOptions get() = dynamicOptions?.let(staticOptions::merging) ?: staticOptions

    open fun setOptions(next: ScreenOptions) {
        dynamicOptions = dynamicOptions?.merging(next) ?: next
        layout.apply(options, navigation)
        stack?.optionsChanged(this)
    }

    /** Sends an event now, or as soon as the screen is drawn. Native screens ignore events. */
    open fun deliver(event: NativeEvent) {}
    open suspend fun confirmBack(): Boolean = true

    /** The screen left the stack for good. */
    open fun close() {}
}

internal class NativeScreen(
    context: Context, colors: ShellColors?, id: String, url: String, route: String, presentation: Presentation, openerId: String?, options: ScreenOptions,
) : Screen(context, colors, id, url, route, presentation, openerId, options) {
    override val phase = ScreenPhase.Native

    fun setContent(view: View) = layout.body.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
}

internal fun ScreenOptions.merging(other: ScreenOptions): ScreenOptions {
    val merged = toJson()
    val next: JSONObject = other.toJson()
    next.keys().forEach { merged.put(it, next.get(it)) }
    return ScreenOptions.fromJson(merged)
}
