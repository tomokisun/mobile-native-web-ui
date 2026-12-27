import UIKit
import WebKit

final class ShellUI: UiModule {
    private unowned let shell: Shell
    private weak var toast: UIView?
    init(shell: Shell) { self.shell = shell }

    func alert(_ params: AlertParams, from screen: ScreenHandle) async -> ChoiceResult {
        await shell.presentationsSettle()
        return await withCheckedContinuation { continuation in
            let answer = Answer(continuation, otherwise: ChoiceResult())
            let alert = UIAlertController(title: params.title, message: params.message, preferredStyle: .alert)
            for button in params.buttons {
                let style: UIAlertAction.Style = switch button.style {
                case .cancel: .cancel
                case .destructive: .destructive
                case .default, nil: .default
                }
                alert.addAction(UIAlertAction(title: button.title, style: style) { _ in answer.send(ChoiceResult(id: button.id)) })
            }
            // An alert without buttons could never be closed.
            if params.buttons.isEmpty {
                alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in answer.send(ChoiceResult()) })
            }
            shell.topViewController.present(alert, animated: true)
        }
    }

    /// The page stands still until this returns.
    func show(_ dialog: PageDialog) async -> PageDialog.Reply {
        await shell.presentationsSettle()
        return await withCheckedContinuation { continuation in
            let answer = Answer(continuation, otherwise: PageDialog.Reply(isConfirmed: false, text: ""))
            let alert = UIAlertController(title: nil, message: dialog.message, preferredStyle: .alert)
            if case .prompt(let text) = dialog.kind { alert.addTextField { $0.text = text } }
            if case .alert = dialog.kind {} else {
                alert.addAction(UIAlertAction(title: shell.strings.cancel, style: .cancel) { _ in
                    answer.send(PageDialog.Reply(isConfirmed: false, text: ""))
                })
            }
            let confirm = UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
                answer.send(PageDialog.Reply(isConfirmed: true, text: alert?.textFields?.first?.text ?? ""))
            }
            alert.addAction(confirm)
            alert.preferredAction = confirm
            shell.topViewController.present(alert, animated: true)
        }
    }

    func actionSheet(_ params: MenuParams, from screen: ScreenHandle) async -> ChoiceResult {
        await shell.presentationsSettle()
        return await withCheckedContinuation { continuation in
            let answer = Answer(continuation, otherwise: ChoiceResult())
            let sheet = UIAlertController(title: params.title, message: params.message, preferredStyle: .actionSheet)
            for item in params.items {
                let action = UIAlertAction(title: item.title, style: item.destructive == true ? .destructive : .default) { _ in
                    answer.send(ChoiceResult(id: item.id))
                }
                action.isEnabled = item.disabled != true
                sheet.addAction(action)
            }
            sheet.addAction(UIAlertAction(title: shell.strings.cancel, style: .cancel) { _ in
                answer.send(ChoiceResult())
            })
            if let popover = sheet.popoverPresentationController {
                let source = webView(of: screen) ?? shell.topViewController.view!
                popover.sourceView = source
                popover.sourceRect = params.anchor.map { frame($0, in: source) } ?? CGRect(x: source.bounds.midX, y: source.bounds.midY, width: 0, height: 0)
            }
            shell.topViewController.present(sheet, animated: true)
        }
    }

    func menu(_ params: MenuParams, from screen: ScreenHandle) async -> ChoiceResult {
        guard !params.items.isEmpty else { return ChoiceResult() }
        guard #available(iOS 17.4, *), let anchor = params.anchor, let source = webView(of: screen) else {
            return await actionSheet(params, from: screen)
        }
        // UIKit does not open a menu outside the window, and does not say so.
        guard source.window != nil else { return ChoiceResult() }
        return await withCheckedContinuation { continuation in
            let answer = Answer(continuation, otherwise: ChoiceResult())
            let button = MenuAnchor(frame: frame(anchor, in: source))
            button.onClose = { id in answer.send(ChoiceResult(id: id)) }
            button.menu = UIMenu(title: params.title ?? "", children: params.items.map { item in
                item.action { [weak button] in button?.chosen = item.id }
            })
            source.addSubview(button)
            button.open()
        }
    }

    func datePicker(_ params: DatePickerParams, from screen: ScreenHandle) async -> DatePickerResult {
        await shell.presentationsSettle()
        return await withCheckedContinuation { continuation in
            let answer = Answer(continuation, otherwise: DatePickerResult())
            let picker = DatePickerController(params: params, strings: shell.strings, language: shell.language) { date in
                answer.send(DatePickerResult(value: date.map { $0.timeIntervalSince1970 * 1000 }))
            }
            let sheet = UINavigationController(rootViewController: picker)
            sheet.sheetPresentationController?.detents = [.medium()]
            sheet.presentationController?.delegate = picker
            shell.topViewController.present(sheet, animated: true)
        }
    }

    func toast(_ params: ToastParams, from screen: ScreenHandle) {
        guard let window = shell.rootViewController.view.window else { return }
        toast?.removeFromSuperview()
        let view = ToastView(message: params.message)
        window.addSubview(view)
        NSLayoutConstraint.activate([
            view.centerXAnchor.constraint(equalTo: window.centerXAnchor),
            view.bottomAnchor.constraint(equalTo: window.safeAreaLayoutGuide.bottomAnchor, constant: -72),
            view.widthAnchor.constraint(lessThanOrEqualTo: window.widthAnchor, constant: -48),
        ])
        toast = view
        view.show(for: params.duration == .long ? 4 : 2)
        UIAccessibility.post(notification: .announcement, argument: params.message)
    }

    private func webView(of screen: ScreenHandle) -> UIView? {
        (screen.viewController as? WebScreenController)?.webView?.webView
    }

    /// CSS viewport coordinates start below the bars that inset the scroll view.
    private func frame(_ rect: Rect, in view: UIView) -> CGRect {
        let inset = (view as? WKWebView)?.scrollView.adjustedContentInset ?? .zero
        return CGRect(x: rect.x + inset.left, y: rect.y + inset.top, width: rect.width, height: rect.height)
    }
}

/// An invisible button that opens its menu where the web control is.
private final class MenuAnchor: UIButton {
    var chosen: String?
    var onClose: ((String?) -> Void)?
    private var isShown = false

    override init(frame: CGRect) {
        super.init(frame: frame)
        showsMenuAsPrimaryAction = true
        isAccessibilityElement = false
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    @available(iOS 17.4, *)
    func open() {
        performPrimaryAction()
        // Something else may be in the way, for example a menu that is still closing.
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            if let self, !isShown { close() }
        }
    }

    private func close() {
        onClose?(chosen)
        onClose = nil
        removeFromSuperview()
    }

    override func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, willDisplayMenuFor configuration: UIContextMenuConfiguration, animator: (any UIContextMenuInteractionAnimating)?
    ) {
        super.contextMenuInteraction(interaction, willDisplayMenuFor: configuration, animator: animator)
        isShown = true
    }

    override func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, willEndFor configuration: UIContextMenuConfiguration, animator: (any UIContextMenuInteractionAnimating)?
    ) {
        super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
        if let animator { animator.addCompletion { [self] in close() } } else { close() }
    }
}

private final class DatePickerController: UIViewController, UIAdaptivePresentationControllerDelegate {
    private let picker = UIDatePicker()
    private var completion: ((Date?) -> Void)?

    init(params: DatePickerParams, strings: ShellStrings, language: ShellLanguage?, completion: @escaping (Date?) -> Void) {
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
        title = params.title
        let date = { (ms: Double) in Date(timeIntervalSince1970: ms / 1000) }
        switch params.mode {
        case .date: picker.datePickerMode = .date
        case .time: picker.datePickerMode = .time
        case .datetime: picker.datePickerMode = .dateAndTime
        }
        if let language { picker.locale = Locale(identifier: language.formatLocale) }
        picker.preferredDatePickerStyle = params.mode == .time ? .wheels : .inline
        picker.minimumDate = params.min.map(date)
        picker.maximumDate = params.max.map(date)
        picker.date = params.value.map(date) ?? Date()
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: strings.cancel, primaryAction: UIAction(title: strings.cancel) { [weak self] _ in
            self?.close(with: nil)
        })
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: strings.done, primaryAction: UIAction(title: strings.done) { [weak self] _ in
            self?.close(with: self?.picker.date)
        })
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        picker.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(picker)
        NSLayoutConstraint.activate([
            picker.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            picker.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            picker.widthAnchor.constraint(lessThanOrEqualTo: view.layoutMarginsGuide.widthAnchor),
        ])
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish(nil) }

    private func close(with date: Date?) {
        dismiss(animated: true)
        finish(date)
    }

    private func finish(_ date: Date?) {
        completion?(date)
        completion = nil
    }
}

private final class ToastView: UIVisualEffectView {
    init(message: String) {
        super.init(effect: UIBlurEffect(style: .systemThickMaterial))
        let label = UILabel()
        label.text = message
        label.font = .preferredFont(forTextStyle: .subheadline)
        label.adjustsFontForContentSizeCategory = true
        label.numberOfLines = 0
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(label)
        translatesAutoresizingMaskIntoConstraints = false
        isUserInteractionEnabled = false
        layer.cornerRadius = 20
        clipsToBounds = true
        NSLayoutConstraint.activate([
            label.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 11),
            label.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -11),
            label.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 18),
            label.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -18),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func show(for seconds: TimeInterval) {
        alpha = 0
        UIView.animate(withDuration: 0.2) { self.alpha = 1 }
        // Not with `delay`, which sets the alpha at once and hides the toast from VoiceOver.
        Task {
            try? await Task.sleep(for: .seconds(seconds))
            UIView.animate(withDuration: 0.3) { self.alpha = 0 } completion: { _ in self.removeFromSuperview() }
        }
    }
}
