import UIKit

/// A native stack of screens: one per tab, one per modal.
@MainActor
final class StackController: UINavigationController, UINavigationControllerDelegate, UIGestureRecognizerDelegate, UIAdaptivePresentationControllerDelegate {
    private let shell: Shell
    private var known: [UIViewController]
    /// True while the next screen is being prepared; more taps are ignored until it is pushed.
    var isOpening = false

    init(screens: [UIViewController], shell: Shell) {
        self.shell = shell
        known = screens
        super.init(nibName: nil, bundle: nil)
        viewControllers = screens
        delegate = self
        navigationBar.prefersLargeTitles = true
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        // Keeps swipe-back working on screens without a bar, and lets the back guard answer it.
        interactivePopGestureRecognizer?.delegate = self
    }

    var isModal: Bool { presentingViewController != nil && tabBarController == nil }
    var screens: [WebScreenController] { viewControllers.compactMap { $0 as? WebScreenController } }

    // MARK: Changes

    func navigationController(_ navigationController: UINavigationController, willShow viewController: UIViewController, animated: Bool) {
        setNavigationBarHidden((viewController as? WebScreenController)?.options.headerShown == false, animated: animated)
        applyGuard()
        if animated, viewController !== known.last, known.contains(viewController) { drawNextBack() }
    }

    /// The screens the user can go back to next are drawn while this one slides away.
    private func drawNextBack() {
        viewControllers.suffix(shell.configuration.liveWindow).reversed().forEach { ($0 as? WebScreenController)?.setWantsLive(true) }
        transitionCoordinator?.animate(alongsideTransition: nil) { [shell] context in
            // The swipe back was let go. A turn later, the stack is certain to be whole again.
            if context.isCancelled { Task { shell.applyLiveWindow() } }
        }
    }

    func navigationController(_ navigationController: UINavigationController, didShow viewController: UIViewController, animated: Bool) {
        settle()
    }

    /// Reports screens that left the stack, then applies the live window.
    func settle() {
        let closed = known.filter { !viewControllers.contains($0) }
        known = viewControllers
        applyGuard()
        shell.didClose(closed)
        shell.applyLiveWindow()
    }

    func transitionEnds() async {
        let deadline = ContinuousClock.now + .seconds(2)
        while transitionCoordinator != nil, ContinuousClock.now < deadline { try? await Task.sleep(for: .milliseconds(16)) }
    }

    func replaceTop(with viewController: UIViewController) {
        known.removeAll { $0 === topViewController }
        known.append(viewController)
        (topViewController as? WebScreenController)?.close()
        setViewControllers(viewControllers.dropLast() + [viewController], animated: false)
    }

    func optionsChanged(for screen: WebScreenController) {
        guard topViewController === screen else { return }
        let hidden = screen.options.headerShown == false
        if hidden != isNavigationBarHidden { setNavigationBarHidden(hidden, animated: false) }
        applyDetents()
    }

    // MARK: Back guard

    /// Runs on every change of the stack too, because screens usually set their guard before they are pushed.
    func applyGuard() {
        guard let screen = topViewController else { return }
        let guarded = screen.screenHandle?.guarded == true
        screen.navigationItem.backAction = guarded
            ? UIAction { [weak self, weak screen] _ in self?.leaveIfAllowed(screen) }
            : nil
        if #available(iOS 26, *) { interactiveContentPopGestureRecognizer?.isEnabled = !guarded }
        isModalInPresentation = viewControllers.contains { $0.screenHandle?.guarded == true }
    }

    private func leaveIfAllowed(_ screen: UIViewController?) {
        guard let screen, screen === topViewController else { return }
        Task {
            guard await (screen as? WebScreenController)?.confirmBack() ?? true, screen === topViewController else { return }
            popViewController(animated: true)
        }
    }

    func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        guard viewControllers.count > 1, transitionCoordinator == nil, !isOpening else { return false }
        guard topViewController?.screenHandle?.guarded == true else { return true }
        leaveIfAllowed(topViewController)
        return false
    }

    /// The pop gesture wins over scrolling inside the WebView, as it does on native lists.
    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
        gestureRecognizer === interactivePopGestureRecognizer
    }

    // MARK: Modal

    /// The two-finger scrub of VoiceOver. It asks a guarded screen first, as the back button does.
    override func accessibilityPerformEscape() -> Bool {
        if viewControllers.count > 1 {
            guard transitionCoordinator == nil, !isOpening else { return true }
            leaveIfAllowed(topViewController)
            return true
        }
        guard isModal else { return super.accessibilityPerformEscape() }
        if isModalInPresentation, let presentationController {
            presentationControllerDidAttemptToDismiss(presentationController)
        } else {
            shell.dismiss(self)
        }
        return true
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        shell.didDismiss(self)
    }

    func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) {
        guard let guarded = viewControllers.last(where: { $0.screenHandle?.guarded == true }) as? WebScreenController else { return }
        Task {
            if await guarded.confirmBack() { shell.dismiss(self) }
        }
    }

    func applyDetents() {
        guard let sheet = sheetPresentationController, let options = (topViewController as? WebScreenController)?.options else { return }
        let detents = (options.sheetDetents ?? []).map { $0 == .medium ? UISheetPresentationController.Detent.medium() : .large() }
        guard !detents.isEmpty, detents.map(\.identifier) != sheet.detents.map(\.identifier) else { return }
        sheet.animateChanges { sheet.detents = detents }
        sheet.prefersGrabberVisible = options.sheetGrabber ?? (detents.count > 1)
    }
}
