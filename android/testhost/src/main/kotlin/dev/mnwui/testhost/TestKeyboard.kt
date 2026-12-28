package dev.mnwui.testhost

import android.graphics.Color
import android.inputmethodservice.InputMethodService
import android.view.View
import android.widget.FrameLayout

/** An empty keyboard. The tests type through its `currentInputConnection`, as a Japanese one does. */
class TestKeyboard : InputMethodService() {
    override fun onCreate() {
        super.onCreate()
        current = this
    }

    override fun onDestroy() {
        current = null
        super.onDestroy()
    }

    override fun onCreateInputView(): View = FrameLayout(this).apply {
        setBackgroundColor(Color.GRAY)
        addView(View(context), FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, (260 * resources.displayMetrics.density).toInt()))
    }

    // An emulator has a hardware keyboard, which would keep this one closed.
    override fun onEvaluateInputViewShown() = true.also { super.onEvaluateInputViewShown() }

    override fun onEvaluateFullscreenMode() = false

    companion object {
        var current: TestKeyboard? = null
            private set
    }
}
