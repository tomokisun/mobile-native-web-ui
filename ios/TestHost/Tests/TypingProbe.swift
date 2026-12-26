@testable import MNWUI
@testable import TestHost
import WebKit
import XCTest

@MainActor
final class TypingProbe: XCTestCase {
    private var shell: Shell!
    private var log: [String] = []
    private var keyboardTop: CGFloat = 0
    private func note(_ text: String) { print("PROBE \(text)") }
    private var page: WKWebView { shell.visibleScreen!.webView!.webView }
    private var content: UIView { page.scrollView.subviews.first { "\(type(of: $0))" == "WKContentView" }! }
    private func js(_ s: String) async -> Any? { do { return try await page.callAsyncJavaScript(s, contentWorld: .page) } catch { return "error \(error)" } }
    private func evaluate(_ s: String) { page.evaluateJavaScript(s, completionHandler: nil) }
    private func pause(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }
    private func until(_ seconds: Double, _ c: () async -> Bool) async -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end { if await c() { return true }; await pause(30) }
        return false
    }
    private func open(_ url: String) async {
        shell.open(URL(string: "app://\(url)")!)
        let ok = await until(60) { shell.status.visibleURL == url && shell.status.screens.first { $0.isVisible }?.phase == .ready && shell.visibleScreen?.transitionCoordinator == nil }
        note("open \(url) \(ok)")
    }
    private func state(_ what: String) async {
        let info = await js("const v = visualViewport, b = document.querySelector('#bar')?.getBoundingClientRect(); return [document.activeElement.name ?? document.activeElement.tagName, 'inner ' + innerHeight, 'client ' + document.documentElement.clientHeight, 'vv ' + v.height + ' @' + v.offsetTop, 'y ' + scrollY, 'h ' + document.documentElement.scrollHeight, 'bar ' + b?.top + '-' + b?.bottom, 'inset ' + getComputedStyle(document.documentElement).getPropertyValue('--mnwui-bottom-inset')].join(', ')")
        let s = page.scrollView
        note("\(what): keyboardTop \(keyboardTop), first \(content.isFirstResponder), page \(info ?? "nil"), offset \(s.contentOffset.y) inset \(s.adjustedContentInset) bounds \(s.bounds.height)")
    }

    func testProbe() async throws {
        for name in [UIResponder.keyboardWillShowNotification, UIResponder.keyboardDidShowNotification, UIResponder.keyboardWillHideNotification] {
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { n in
                let f = (n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect) ?? .zero
                MainActor.assumeIsolated { self.keyboardTop = name == UIResponder.keyboardWillHideNotification ? 0 : f.minY; self.note("\(name.rawValue) \(f)") }
            }
        }
        _ = await until(120) { SceneDelegate.shared != nil }
        shell = SceneDelegate.shared.startShell()
        _ = await until(120) { self.shell.status.screens.first?.phase == .ready }

        for (name, run) in [
            ("A evaluate focus", { self.evaluate("document.querySelector('[name=family]').focus()") }),
            ("B page focus, then first responder", { self.evaluate("setTimeout(() => document.querySelector('[name=family]').focus(), 100)"); await self.pause(500); self.note("became \(self.page.becomeFirstResponder())") }),
            ("C as B, then evaluate blur and focus", { self.evaluate("setTimeout(() => document.querySelector('[name=family]').focus(), 100)"); await self.pause(500); _ = self.page.becomeFirstResponder(); await self.pause(500); self.evaluate("(() => { const f = document.activeElement; f.blur(); f.focus(); })()") }),
            ("D first responder, then page focus", { _ = self.page.becomeFirstResponder(); await self.pause(300); self.evaluate("setTimeout(() => document.querySelector('[name=family]').focus(), 100)") }),
            ("E page focus, then evaluate blur and focus", { self.evaluate("setTimeout(() => document.querySelector('[name=family]').focus(), 100)"); await self.pause(500); self.evaluate("(() => { const f = document.activeElement; f.blur(); f.focus(); })()") }),
        ] as [(String, () async -> Void)] {
            await open("/typing")
            await run()
            let shown = await until(20) { self.keyboardTop > 0 }
            note("RESULT \(name): keyboard \(shown)")
            await pause(1000)
            await state(name)
            shell.visibleScreen!.navigationController!.popViewController(animated: true)
            _ = await until(20) { self.shell.status.visibleURL == "/" && self.shell.visibleScreen?.transitionCoordinator == nil }
            await pause(800)
            note("after pop keyboardTop \(keyboardTop)")
        }

        // Composition
        await open("/typing")
        evaluate("window.ev = []; for (const t of ['compositionstart', 'compositionend', 'input', 'keydown', 'blur']) addEventListener(t, (e) => ev.push(t + ':' + (e.key ?? e.data ?? '') + ':' + (e.target.value ?? '')), true)")
        evaluate("document.querySelector('[name=phone]').focus()")
        _ = page.becomeFirstResponder()
        _ = await until(20) { self.keyboardTop > 0 }
        guard let input = content as? UITextInput else { return note("no UITextInput") }
        func value(_ n: String) async -> String { "\(await js("return document.querySelector('[name=\(n)]').value") ?? "nil")" }
        for text in ["ｋ", "か", "かｎ", "０９"] {
            input.setMarkedText(text, selectedRange: NSRange(location: text.count, length: 0)); await pause(300)
            note("phone \(text) -> \(await value("phone"))")
        }
        input.unmarkText(); await pause(500)
        note("phone unmarked \(await value("phone"))")
        input.setMarkedText("－", selectedRange: NSRange(location: 1, length: 0)); await pause(300)
        input.insertText("－１"); await pause(500)
        note("phone inserted \(await value("phone"))")
        input.insertText("\n"); await pause(800)
        await state("phone after return")
        for text in ["て", "てすと"] { input.setMarkedText(text, selectedRange: NSRange(location: text.count, length: 0)); await pause(300) }
        note("message composing \(await value("message"))")
        evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.includes('送信')).click()"); await pause(800)
        note("message after send '\(await value("message"))' sent \(await js("return document.querySelector('#sent').textContent") ?? "")")
        input.setMarkedText("つぎ", selectedRange: NSRange(location: 2, length: 0)); await pause(300)
        input.insertText("次"); await pause(500)
        note("message next \(await value("message"))")
        input.setMarkedText("とちゅう", selectedRange: NSRange(location: 4, length: 0)); await pause(300)
        note("events \(await js("return ev.join(' ')") ?? "")")
        // A bar at the bottom with the keyboard open.
        _ = await js("document.body.insertAdjacentHTML('beforeend', '<div style=\"height:900px\"></div><div id=\"bar\" style=\"position:fixed;left:0;right:0;bottom:0;height:40px;background:red\"></div>')")
        await pause(500); await state("bar, keyboard, top")
        for y in [100, 300, 5000] { _ = await js("scrollTo(0, \(y))"); await pause(700); await state("bar, keyboard, scrolled \(y)") }
        // Leaving in the middle of a composition.
        evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.includes('次へ')).click()")
        _ = await until(30) { self.shell.status.visibleURL == "/items/1" && self.shell.visibleScreen?.transitionCoordinator == nil }
        await pause(1000); await state("pushed while composing")
        shell.visibleScreen!.navigationController!.popViewController(animated: true)
        _ = await until(20) { self.shell.status.visibleURL == "/typing" && self.shell.visibleScreen?.transitionCoordinator == nil }
        await pause(1500); await state("back"); note("message back \(await value("message"))")
        evaluate("document.querySelector('[name=message]').focus()"); await pause(1000)
        input.insertText("\n"); await pause(1000); await state("done")
    }
}
