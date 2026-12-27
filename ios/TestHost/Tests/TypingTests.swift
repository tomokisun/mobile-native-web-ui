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
            try await wait("\(text) in \(name)") { try await value(name) == confirmed + text }
        }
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
        try await compose("て", "てすと", in: "message", with: input)
        _ = try await js("[...document.querySelectorAll('button')].find((b) => b.textContent.includes('送信')).click()")
        try await wait("sent") { try await js("return document.querySelector('#sent').textContent") as? String == "てすと" }
        try await Task.sleep(for: .milliseconds(300))
        let left = try await value("message")
        XCTAssertEqual(left, "")
        XCTAssertTrue(isKeyboardShown)
        try await compose("つぎ", in: "message", with: input)
        input.insertText("次")
        try await wait("next message") { try await value("message") == "次" }
    }
}
