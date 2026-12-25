package com.example.mnwui.poc

import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel

class MainActivity : ComponentActivity() {
    private val scope = MainScope()
    private lateinit var navigator: ShellNavigator

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Metrics.mark("app.launch")

        // Spares render in `parking`, under the screen stack: laid out at screen size but never seen.
        val root = FrameLayout(this)
        val parking = FrameLayout(this)
        val stack = FrameLayout(this)
        root.addView(parking, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.addView(stack, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        setContentView(root)

        val pool = SparePool(this, scope, parking)
        navigator = ShellNavigator(this, scope, pool, stack)

        val scenario = intent.getStringExtra("mnwuiScenario")
        val iterations = intent.getIntExtra("mnwuiIterations", 30)
        navigator.start("/list?n=200") {
            if (scenario != null) {
                val out = getExternalFilesDir(null) ?: filesDir
                ScenarioRunner(navigator, out, iterations).run()
            }
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}
