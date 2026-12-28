@testable import MNWUI
@testable import TestHost
import WebKit
import XCTest

/// Types into the screens the way a Japanese keyboard does, with text that changes until it is confirmed.
@MainActor
final class TypingTests: XCTestCase {
    private var shell: Shell!
    private var isKeyboardShown = false
    private var observers: [NSObjectProtocol] = []

    override func setUp() async throws {
        for (name, shown) in [(UIResponder.keyboardDidShowNotification, true), (UIResponder.keyboardDidHideNotification, false)] {
            observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.isKeyboardShown = shown }
            })
        }
        try await wait("scene") { SceneDelegate.shared != nil }
        shell = SceneDelegate.shared.startShell()
        try await wait("first screen") { shell.status.screens.first?.phase == .ready }
    }

    override func tearDown() async throws {
        observers.forEach(NotificationCenter.default.removeObserver)
        SceneDelegate.shared.window?.endEditing(true)
    }

    // MARK: Helpers

    /// A busy simulator can take over a minute to launch a WebContent process.
    private func wait(_ what: String, line: UInt = #line, _ condition: () async throws -> Bool) async throws {
        let deadline = Date().addingTimeInterval(120)
        while Date() < deadline {
            if try await condition() { return }
            try await Task.sleep(for: .milliseconds(30))
        }
        XCTFail("timed out: \(what)", line: line)
        throw BridgeError(code: "timeout", message: what)
    }

    private var page: WKWebView { shell.visibleScreen!.webView!.webView }

    private func js(_ script: String) async throws -> Any? {
        try await page.callAsyncJavaScript(script, contentWorld: .page)
    }

    private func open(_ url: String) async throws {
        shell.open(URL(string: "app://\(url)")!)
        try await wait("visible \(url)") {
            shell.status.visibleURL == url && shell.visibleScreen?.phase == .ready && shell.visibleScreen?.transitionCoordinator == nil
        }
    }

    private func value(_ name: String) async throws -> String? {
        try await js("return document.querySelector('[name=\(name)]').value") as? String
    }

    /// The code of the page focuses the field, so the shell has to open the keyboard.
    private func focus(_ name: String) async throws -> UITextInput {
        _ = try await js("setTimeout(() => document.querySelector('[name=\(name)]').focus(), 50)")
        try await wait("keyboard for \(name)") { try await js("return document.activeElement.name") as? String == name && isKeyboardShown }
        return try input()
    }

    private func input() throws -> UITextInput {
        try XCTUnwrap(page.scrollView.subviews.first { "\(type(of: $0))" == "WKContentView" } as? UITextInput)
    }

    private func compose(_ texts: String..., in name: String, after confirmed: String = "", with input: UITextInput) async throws {
        for text in texts {
            input.setMarkedText(text, selectedRange: NSRange(location: text.count, length: 0))
            do {
                try await wait("\(text) in \(name)") { try await value(name) == confirmed + text }
            } catch {
                let found = try await value(name)
                XCTFail("\(name) has \(found ?? "nothing")")
                throw error
            }
        }
    }

    private func press(_ title: String) async throws {
        _ = try await js("[...document.querySelectorAll('button')].find((b) => b.textContent.includes('\(title)')).click()")
    }

    // MARK: Tests

    func testAScreenOpensWithItsKeyboard() async throws {
        try await open("/typing?focus")
        try await wait("keyboard") { isKeyboardShown }
        let input = try input()
        try await compose("や", "やまだ", in: "family", with: input)
        input.insertText("山田")
        try await wait("confirmed") { try await value("family") == "山田" }
    }

    func testAFieldThatChangesItsTextDoesNotDisturbAComposition() async throws {
        try await open("/typing")
        let input = try await focus("phone")
        try await compose("ｋ", "か", "かｎ", "０９", in: "phone", with: input)
        input.unmarkText()
        try await wait("half-width") { try await value("phone") == "09" }
        try await compose("－", in: "phone", after: "09", with: input)
        input.insertText("－１")
        try await wait("half-width again") { try await value("phone") == "09-1" }
    }

    func testSendingInTheMiddleOfACompositionEmptiesTheField() async throws {
        try await open("/typing")
        let input = try await focus("message")
        func send() async throws {
            try await press("送信")
            try await wait("empty") { try await value("message") == "" }
            try await Task.sleep(for: .milliseconds(300))
            let left = try await value("message")
            XCTAssertEqual(left, "")
            XCTAssertTrue(isKeyboardShown)
        }
        try await compose("て", "てすと", in: "message", with: input)
        try await send()
        try await compose("つ", "つぎ", in: "message", with: input)
        try await send()
        try await compose("さ", "さいご", in: "message", with: input)
        input.insertText("最後")
        try await wait("confirmed") { try await value("message") == "最後" }
        let sent = try await js("return document.querySelector('#sent').textContent") as? String
        XCTAssertEqual(sent, "てすと|つぎ")
    }

    func testATextChosenInTheMiddleOfACompositionTakesItsPlace() async throws {
        try await open("/typing")
        let input = try await focus("message")
        try await compose("と", "とう", in: "message", with: input)
        try await press("東京都")
        try await wait("chosen") { try await value("message") == "東京都" }
        try await Task.sleep(for: .milliseconds(300))
        try await compose("し", "しぶや", in: "message", after: "東京都", with: input)
        input.insertText("渋谷")
        try await wait("confirmed") { try await value("message") == "東京都渋谷" }
    }

    /// Any field of an app, without the parts of the SDK.
    func testAPlainFieldGoesOnAfterItsPageEmptiesIt() async throws {
        try await open("/typing")
        _ = try await js("document.body.insertAdjacentHTML('beforeend', '<textarea name=\"plain\"></textarea>')")
        let input = try await focus("plain")
        try await compose("て", "てすと", in: "plain", with: input)
        _ = try await js("document.activeElement.value = ''")
        try await Task.sleep(for: .milliseconds(300))
        try await compose("つ", "つぎ", in: "plain", with: input)
        input.insertText("次")
        try await wait("confirmed") { try await value("plain") == "次" }
    }

    private nonisolated static func trace(_ text: String) {
        print("TRACE \(Int(Date().timeIntervalSince1970 * 1000) % 10_000_000) \(text)")
    }

    /// WebKit scrolls to the field too, and what that does to the page is only seen in between.
    func testThePageMovesInTheAnimationOfTheKeyboard() async throws {
        var tokens: [NSObjectProtocol] = []
        for name in [UIResponder.keyboardWillShowNotification, UIResponder.keyboardDidShowNotification, UIResponder.keyboardWillHideNotification, UIResponder.keyboardDidHideNotification, UIResponder.keyboardWillChangeFrameNotification] {
            tokens.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { note in
                Self.trace("\(name.rawValue) \(note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] ?? "")")
            })
        }
        try await open("/composer")
        Self.trace("opened")
        let watch = page.scrollView.observe(\.contentOffset, options: [.old, .new]) { _, change in
            MainActor.assumeIsolated { Self.trace("offset \(change.oldValue?.y ?? -1) to \(change.newValue?.y ?? -1) in \(UIView.inheritedAnimationDuration)") }
        }
        defer { watch.invalidate(); tokens.forEach(NotificationCenter.default.removeObserver) }
        let scrollView = page.scrollView
        _ = try await js("scrollTo(0, 500)")
        try await wait("scrolled") { abs(scrollView.contentOffset.y + scrollView.adjustedContentInset.top - 500) < 1 }
        let start = scrollView.contentOffset.y
        let height = scrollView.bounds.height - scrollView.adjustedContentInset.bottom

        let opening = try await positions(of: scrollView) { _ = try await focus("message") }
        let end = scrollView.contentOffset.y
        XCTAssertEqual(end - start, height - scrollView.bounds.height + scrollView.adjustedContentInset.bottom, accuracy: 1)
        XCTAssertGreaterThan(end - start, 100)
        XCTAssertTrue(zip(opening, opening.dropFirst()).allSatisfy { $1 > $0 - 1 }, "from \(start) to \(end): \(opening)")
        XCTAssertLessThanOrEqual(opening.max()!, end + 1)
        let gap = try await js("return document.documentElement.clientHeight - document.querySelector('#bar').getBoundingClientRect().bottom") as? Double
        XCTAssertEqual(try XCTUnwrap(gap), 0, accuracy: 1)

        let closing = try await positions(of: scrollView) {
            Self.trace("blur")
            _ = try await js("document.activeElement.blur()")
            for _ in 0..<12 where isKeyboardShown {
                try await Task.sleep(for: .seconds(1))
                let active = try await js("return document.activeElement.tagName + ' ' + document.activeElement.name + ' ' + document.hasFocus() + ' ' + document.documentElement.clientHeight") as? String
                let content = try input() as? UIView
                let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows).map { "\(type(of: $0)) \($0.isKeyWindow)" }
                let guide = shell.visibleScreen!.view.keyboardLayoutGuide.layoutFrame
                Self.trace("open, active \(active ?? "-"), first responder \(content?.isFirstResponder == true), guide \(guide), windows \(windows)")
            }
            try await wait("closed") { !isKeyboardShown }
        }
        XCTAssertEqual(scrollView.contentOffset.y, start, accuracy: 1)
        XCTAssertTrue(zip(closing, closing.dropFirst()).allSatisfy { $1 < $0 + 1 }, "from \(end) to \(start): \(closing)")
        XCTAssertGreaterThanOrEqual(closing.min()!, start - 1)
    }

    /// Where the page is seen in every frame.
    private func positions(of scrollView: UIScrollView, during action: () async throws -> Void) async throws -> [CGFloat] {
        let frames = Frames(scrollView.layer)
        let link = CADisplayLink(target: frames, selector: #selector(Frames.next))
        link.add(to: .main, forMode: .common)
        defer { link.invalidate() }
        try await action()
        try await Task.sleep(for: .milliseconds(500))
        return frames.positions
    }
}

@MainActor
private final class Frames: NSObject {
    private let layer: CALayer
    private(set) var positions: [CGFloat] = []

    init(_ layer: CALayer) { self.layer = layer }

    @objc func next() { positions.append((layer.presentation() ?? layer).bounds.minY) }
}
