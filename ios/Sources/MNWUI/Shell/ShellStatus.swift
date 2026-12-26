/// A read-only view of what the shell is holding, for tests and debug screens.
public struct ShellStatus {
    public enum ScreenPhase: String { case idle, loading, ready, hibernated, failed, native }

    public struct Screen {
        public let id: String
        public let url: String
        public let presentation: Presentation
        public let phase: ScreenPhase
        public let isVisible: Bool
    }

    /// Every open screen: tab by tab, then modals, each from the bottom of its stack.
    public let screens: [Screen]
    /// WebViews held by screens.
    public let liveWebViews: Int
    /// WebViews waiting in the pool, and how many of them could take a screen right now.
    public let spareWebViews: Int
    public let warmSpareWebViews: Int
    public let hibernatedScreens: Int
    public let bundleVersion: String

    public var visibleURL: String? { screens.last { $0.isVisible }?.url }
}
