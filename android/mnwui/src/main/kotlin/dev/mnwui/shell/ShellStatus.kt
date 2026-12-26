package dev.mnwui.shell

import dev.mnwui.contract.Presentation

enum class ScreenPhase { Idle, Loading, Ready, Hibernated, Failed, Native }

/** A read-only view of what the shell is holding, for tests and debug screens. */
data class ShellStatus(
    /** Every open screen: tab by tab, then modals, each from the bottom of its stack. */
    val screens: List<Screen>,
    /** WebViews held by screens. */
    val liveWebViews: Int,
    /** WebViews waiting in the pool, and how many of them could take a screen right now. */
    val spareWebViews: Int,
    val warmSpareWebViews: Int,
    val hibernatedScreens: Int,
    val bundleVersion: String,
) {
    data class Screen(val id: String, val url: String, val presentation: Presentation, val phase: ScreenPhase, val isVisible: Boolean)

    val visibleUrl: String? get() = screens.lastOrNull { it.isVisible }?.url
}
