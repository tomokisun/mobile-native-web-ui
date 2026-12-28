package dev.mnwui.modules

import android.app.DatePickerDialog
import android.app.Dialog
import android.app.TimePickerDialog
import android.text.format.DateFormat
import android.view.Gravity
import android.view.Menu
import android.view.View
import android.widget.FrameLayout
import android.widget.PopupMenu
import android.widget.Toast
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import dev.mnwui.contract.AlertButtonStyle
import dev.mnwui.contract.AlertParams
import dev.mnwui.contract.ChoiceResult
import dev.mnwui.contract.DatePickerMode
import dev.mnwui.contract.DatePickerParams
import dev.mnwui.contract.DatePickerResult
import dev.mnwui.contract.MenuParams
import dev.mnwui.contract.ScreenHandle
import dev.mnwui.contract.ToastDuration
import dev.mnwui.contract.ToastParams
import dev.mnwui.contract.UiModule
import dev.mnwui.shell.Icons
import dev.mnwui.shell.Shell
import dev.mnwui.shell.WebScreen
import dev.mnwui.shell.menuTitle
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Calendar
import kotlin.coroutines.resume

internal class ShellUi(private val shell: Shell) : UiModule {
    private val activity get() = shell.activity
    private val context get() = shell.context

    override suspend fun alert(params: AlertParams, screen: ScreenHandle): ChoiceResult = suspendCancellableCoroutine { continuation ->
        val builder = MaterialAlertDialogBuilder(context).setTitle(params.title).setMessage(params.message)
        val cancel = params.buttons.firstOrNull { it.style == AlertButtonStyle.Cancel }
        val others = params.buttons.filter { it !== cancel }
        if (others.size > 2) {
            // A dialog has three button slots; more choices become a list.
            builder.setMessage(null)
            builder.setTitle(listOfNotNull(params.title, params.message).joinToString("\n"))
            builder.setItems(others.map { it.title }.toTypedArray()) { _, index -> continuation.finish(ChoiceResult(others[index].id)) }
        } else {
            others.lastOrNull()?.let { button -> builder.setPositiveButton(button.title) { _, _ -> continuation.finish(ChoiceResult(button.id)) } }
            if (others.size == 2) builder.setNeutralButton(others[0].title) { _, _ -> continuation.finish(ChoiceResult(others[0].id)) }
        }
        cancel?.let { button -> builder.setNegativeButton(button.title) { _, _ -> continuation.finish(ChoiceResult(button.id)) } }
        // Dismissing with back or outside counts as the cancel button.
        builder.setOnDismissListener { continuation.finish(ChoiceResult(cancel?.id)) }
        show(builder.create(), continuation)
    }

    override suspend fun actionSheet(params: MenuParams, screen: ScreenHandle): ChoiceResult = suspendCancellableCoroutine { continuation ->
        val sheet = BottomSheetDialog(context)
        sheet.setContentView(
            ActionList(context, params) { id ->
                continuation.finish(ChoiceResult(id))
                sheet.dismiss()
            },
        )
        sheet.setOnDismissListener { continuation.finish(ChoiceResult()) }
        show(sheet, continuation)
    }

    override suspend fun menu(params: MenuParams, screen: ScreenHandle): ChoiceResult {
        val anchor = params.anchor
        val webView = (screen as? WebScreen)?.webView?.webView
        if (anchor == null || webView == null) return actionSheet(params, screen)
        // The system shows no menu without items and does not say so.
        if (params.items.isEmpty()) return ChoiceResult()
        val density = activity.resources.displayMetrics.density
        val origin = IntArray(2).also(webView::getLocationInWindow)
        val rootOrigin = IntArray(2).also(shell.view::getLocationInWindow)
        // PopupMenu needs a view to sit under, so one is placed over the web control.
        val target = View(context)
        shell.view.addView(
            target,
            FrameLayout.LayoutParams((anchor.width * density).toInt(), (anchor.height * density).toInt()).apply {
                gravity = Gravity.TOP or Gravity.LEFT
                leftMargin = origin[0] - rootOrigin[0] + (anchor.x * density).toInt()
                topMargin = origin[1] - rootOrigin[1] + (anchor.y * density).toInt()
            },
        )
        var onResize: View.OnLayoutChangeListener? = null
        try {
            return suspendCancellableCoroutine { continuation ->
                val popup = PopupMenu(context, target)
                // The control is somewhere else once the window has another size.
                onResize = View.OnLayoutChangeListener { _, left, _, right, _, oldLeft, _, oldRight, _ ->
                    if (right - left != oldRight - oldLeft) target.post { popup.dismiss() }
                }.also(shell.view::addOnLayoutChangeListener)
                popup.setForceShowIcon(true)
                params.items.forEachIndexed { index, item ->
                    popup.menu.add(Menu.NONE, index, index, item.menuTitle(target)).apply {
                        icon = Icons.find(context, null, item.systemIcon)
                        isEnabled = item.disabled != true
                        isCheckable = item.checked != null
                        isChecked = item.checked == true
                    }
                }
                popup.setOnMenuItemClickListener {
                    continuation.finish(ChoiceResult(params.items[it.itemId].id))
                    true
                }
                popup.setOnDismissListener { continuation.finish(ChoiceResult()) }
                target.post {
                    // The activity may have left the screen in between.
                    if (runCatching { popup.show() }.isFailure) continuation.finish(ChoiceResult())
                }
            }
        } finally {
            shell.view.removeOnLayoutChangeListener(onResize)
            shell.view.removeView(target)
        }
    }

    override suspend fun datePicker(params: DatePickerParams, screen: ScreenHandle): DatePickerResult {
        val calendar = Calendar.getInstance()
        params.value?.let { calendar.timeInMillis = it.toLong() }
        if (params.mode != DatePickerMode.Time && !pickDate(params, calendar)) return DatePickerResult()
        if (params.mode != DatePickerMode.Date && !pickTime(params, calendar)) return DatePickerResult()
        val value = calendar.timeInMillis.toDouble()
        // The time picker has no limits of its own.
        return DatePickerResult(value.coerceAtLeast(params.min ?: value).let { it.coerceAtMost(params.max ?: it) })
    }

    private suspend fun pickDate(params: DatePickerParams, calendar: Calendar): Boolean = suspendCancellableCoroutine { continuation ->
        val dialog = DatePickerDialog(
            context,
            { _, year, month, day ->
                calendar.set(year, month, day)
                continuation.finish(true)
            },
            calendar.get(Calendar.YEAR), calendar.get(Calendar.MONTH), calendar.get(Calendar.DAY_OF_MONTH),
        )
        params.title?.let(dialog::setTitle)
        params.min?.let { dialog.datePicker.minDate = it.toLong() }
        params.max?.let { dialog.datePicker.maxDate = it.toLong() }
        dialog.setOnDismissListener { continuation.finish(false) }
        show(dialog, continuation)
    }

    private suspend fun pickTime(params: DatePickerParams, calendar: Calendar): Boolean = suspendCancellableCoroutine { continuation ->
        val dialog = TimePickerDialog(
            context,
            { _, hour, minute ->
                calendar.set(Calendar.HOUR_OF_DAY, hour)
                calendar.set(Calendar.MINUTE, minute)
                continuation.finish(true)
            },
            calendar.get(Calendar.HOUR_OF_DAY), calendar.get(Calendar.MINUTE), DateFormat.is24HourFormat(activity),
        )
        params.title?.let(dialog::setTitle)
        dialog.setOnDismissListener { continuation.finish(false) }
        show(dialog, continuation)
    }

    override suspend fun toast(params: ToastParams, screen: ScreenHandle) {
        Toast.makeText(context, params.message, if (params.duration == ToastDuration.Long) Toast.LENGTH_LONG else Toast.LENGTH_SHORT).show()
    }

    private fun show(dialog: Dialog, continuation: CancellableContinuation<*>) {
        continuation.invokeOnCancellation { dialog.dismiss() }
        dialog.show()
    }
}

/** Dismiss listeners also fire after a choice, so only the first answer counts. */
internal fun <T> CancellableContinuation<T>.finish(value: T) {
    if (isActive) resume(value)
}
