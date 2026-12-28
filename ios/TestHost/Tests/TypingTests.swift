@testable import MNWUI
@testable import TestHost
import WebKit
import XCTest

/// Types into the screens the way a Japanese keyboard does, with text that changes until it is confirmed.
@MainActor
final class TypingTests: XCTestCase {
    private var shell: Shell!
    private static var isKeyboardUp = false
    private var isKeyboardShown = false
    /// iOS closed the keyboard because it lost the connection to its process.
    private var isKeyboardLost = false
    private var observers: [NSObjectProtocol] = []
    /// What the keyboard did, in milliseconds since the start of the test.
    private var keyboardLog: [String] = []

    override func setUp() async throws {
        let began = Date()
        for (name, what) in [(UIResponder.keyboardWillShowNotification, "opens"), (UIResponder.keyboardDidShowNotification, "is open"), (UIResponder.keyboardWillHideNotification, "closes"), (UIResponder.keyboardDidHideNotification, "is closed")] {
            observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { [weak self] _ in
                let callers = what == "closes" ? Self.callers() : ""
                let entry = "\(Int(Date().timeIntervalSince(began) * 1000)) \(what)\(callers)"
                MainActor.assumeIsolated {
                    self?.keyboardLog.append(entry)
                    if callers.contains("queue_failedConnection") { self?.isKeyboardLost = true }
                }
            })
        }
        for (name, shown) in [(UIResponder.keyboardDidShowNotification, true), (UIResponder.keyboardDidHideNotification, false)] {
            observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.isKeyboardShown = shown }
            })
        }
        try await wait("scene") { SceneDelegate.shared != nil }
        shell = SceneDelegate.shared.startShell()
        try await wait("first screen") { shell.status.screens.first?.phase == .ready }
        try await startKeyboard()
    }

    /// Who closes the keyboard.
    private nonisolated static func callers() -> String {
        var names = ""
        for frame in Thread.callStackSymbols.dropFirst(4).prefix(50) {
            let parts: [Substring] = frame.split(separator: " ", omittingEmptySubsequences: true)
            names += " < " + parts.dropFirst(3).prefix(2).joined(separator: " ")
        }
        return names
    }

    /// The keyboard is a process of its own. While it starts on a fresh simulator, iOS can lose the connection to it,
    /// and then takes the focus away from the field and closes the keyboard.
    private func startKeyboard() async throws {
        guard !Self.isKeyboardUp else { return }
        let field = UITextField()
        SceneDelegate.shared.window!.addSubview(field)
        defer { field.removeFromSuperview() }
        try await wait("a keyboard that stays open") {
            field.becomeFirstResponder()
            for _ in 0..<100 where !isKeyboardShown { try await Task.sleep(for: .milliseconds(100)) }
            try await Task.sleep(for: .seconds(2))
            return isKeyboardShown && field.isFirstResponder
        }
        field.resignFirstResponder()
        try await wait("no keyboard") { !isKeyboardShown }
        Self.isKeyboardUp = true
    }

    override func tearDown() async throws {
        observers.forEach(NotificationCenter.default.removeObserver)
        SceneDelegate.shared.window?.endEditing(true)
    }

    // MARK: Helpers

    /// A busy simulator can take over a minute to launch a WebContent process.
    private func wait(_ what: String, seconds: Double = 120, line: UInt = #line, found: () async throws -> String = { "" }, _ condition: () async throws -> Bool) async throws {
        let deadline = Date().addingTimeInterval(seconds)
        while Date() < deadline {
            if try await condition() { return }
            try await Task.sleep(for: .milliseconds(30))
        }
        let state = try await found()
        let screen: WebScreenController? = shell?.visibleScreen
        let content = screen?.webView?.webView
        let isFirst = content?.scrollView.subviews.contains { $0.isFirstResponder } == true
        let place: CGRect = screen?.view.keyboardLayoutGuide.layoutFrame ?? .zero
        XCTFail("timed out: \(what) \(state), page \(content?.frame ?? .zero), first responder \(isFirst), keyboard at \(place) \(keyboardLog)", line: line)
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
        let field = "document.querySelector('[name=\(name)]')"
        let active = { try await self.js("return document.activeElement.name || document.activeElement.tagName") as? String }
        isKeyboardLost = false
        _ = try await js("setTimeout(() => \(field).focus(), 50)")
        try await wait("keyboard for \(name)", found: { "active \(try await active() ?? "-")" }) {
            // A slow simulator can lose it later than in `startKeyboard` too. Nothing else may close it.
            if isKeyboardLost && !isKeyboardShown {
                isKeyboardLost = false
                _ = try await js("\(field).blur(); setTimeout(() => \(field).focus(), 50)")
            }
            return try await active() == name && isKeyboardShown
        }
        return try input()
    }

    private func input() throws -> UITextInput {
        try XCTUnwrap(page.scrollView.subviews.first { "\(type(of: $0))" == "WKContentView" } as? UITextInput)
    }

    private func compose(_ texts: String..., in name: String, after confirmed: String = "", with input: UITextInput) async throws {
        for text in texts {
            input.setMarkedText(text, selectedRange: NSRange(location: text.count, length: 0))
            try await wait("\(text) in \(name)", found: { try await value(name) ?? "nothing" }) { try await value(name) == confirmed + text }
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

    /// WebKit scrolls to the field too, and what that does to the page is only seen in between.
    func testThePageMovesInTheAnimationOfTheKeyboard() async throws {
        try await open("/composer")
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
            _ = try await js("document.activeElement.blur()")
            try await wait("closed", found: {
                let active = try await js("return document.activeElement.tagName") as? String
                return "active \(active ?? "-"), keyboard \(shell.visibleScreen!.view.keyboardLayoutGuide.layoutFrame)"
            }) { !isKeyboardShown }
        }
        XCTAssertEqual(scrollView.contentOffset.y, start, accuracy: 1)
        XCTAssertTrue(zip(closing, closing.dropFirst()).allSatisfy { $1 < $0 + 1 }, "from \(end) to \(start): \(closing)")
        XCTAssertGreaterThanOrEqual(closing.min()!, start - 1)
    }

    func testAFieldAtTheEndOfItsPageIsInViewAndSoIsTheEndAfterwards() async throws {
        for url in ["/end", "/end?vh"] {
            try await open(url)
            let scrollView = page.scrollView
            let end = { scrollView.contentSize.height + scrollView.adjustedContentInset.bottom - scrollView.bounds.height }
            _ = try await js("scrollTo(0, 5000)")
            try await wait("the end of \(url)") { scrollView.contentOffset.y > 0 && abs(scrollView.contentOffset.y - end()) < 1 }

            _ = try await focus("last")
            let place = { try await self.js("return [document.activeElement.getBoundingClientRect().bottom, document.documentElement.clientHeight]") as? [Double] ?? [] }
            try await wait("the field of \(url)", seconds: 20, found: { "\(try await place()), offset \(scrollView.contentOffset.y) of \(end())" }) {
                let found = try await place()
                return found.count == 2 && found[0] <= found[1] + 1 && scrollView.bounds.height < 700
            }
            // `vh` changes the page again, and where that leaves it is up to the browser.
            guard url == "/end" else { return }
            let moves = Moves()
            let watch = scrollView.observe(\.contentOffset) { scrollView, _ in
                MainActor.assumeIsolated { moves.seen.append("\(scrollView.contentOffset.y) in \(scrollView.bounds.height) - \(scrollView.adjustedContentInset.bottom) of \(scrollView.contentSize.height)") }
            }
            defer { watch.invalidate() }
            _ = try await js("document.activeElement.blur()")
            try await wait("closed") { !isKeyboardShown }
            try await wait("the end of \(url) again", seconds: 20, found: { "offset \(scrollView.contentOffset.y) of \(end()) \(moves.seen.suffix(30))" }) { abs(scrollView.contentOffset.y - end()) < 1 }
            try await Task.sleep(for: .milliseconds(500))
            XCTAssertEqual(scrollView.contentOffset.y, end(), accuracy: 1, "\(moves.seen.suffix(30))")
        }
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
private final class Moves { var seen: [String] = [] }

@MainActor
private final class Frames: NSObject {
    private let layer: CALayer
    private(set) var positions: [CGFloat] = []

    init(_ layer: CALayer) { self.layer = layer }

    @objc func next() { positions.append((layer.presentation() ?? layer).bounds.minY) }
}
