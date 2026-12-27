@testable import MNWUI
@testable import TestHost
import WebKit
import XCTest

/// Drives the real shell and WebViews with the bundle in integration/web.
@MainActor
final class ShellTests: XCTestCase {
    private var shell: Shell!

    private static var isWebKitUp = false

    /// The first WebKit process on a fresh simulator can take longer than any screen should.
    override func setUp() async throws {
        guard !Self.isWebKitUp else { return }
        let webView = WKWebView()
        webView.loadHTMLString("<p>up</p>", baseURL: nil)
        try await wait("WebKit", seconds: 120) { try await webView.evaluateJavaScript("document.readyState") as? String == "complete" }
        Self.isWebKitUp = true
    }

    private func start(_ customize: (inout ShellConfiguration) -> Void = { _ in }) async throws {
        try await wait("scene") { SceneDelegate.shared != nil }
        shell = SceneDelegate.shared.startShell(customize)
        try await wait("first screen") { self.shell.status.screens.first?.phase == .ready }
    }

    // MARK: Helpers

    /// A busy simulator can take over a minute to launch a WebContent process.
    private func wait(_ what: String, seconds: Double = 120, line: UInt = #line, _ condition: () async throws -> Bool) async throws {
        let deadline = Date().addingTimeInterval(seconds)
        while Date() < deadline {
            if try await condition() { return }
            try await Task.sleep(for: .milliseconds(30))
        }
        let status = SceneDelegate.shared == nil || shell == nil ? "-" : "\(shell.status)"
        XCTFail("timed out: \(what) at \(Int(Metrics.now()) % 1_000_000)\n\(status)\n\(SceneDelegate.shared.metrics.suffix(12).map { "\(Int($0.at) % 1_000_000) \($0.name) \($0.fields)" }.joined(separator: "\n"))", line: line)
        throw BridgeError(code: "timeout", message: what)
    }

    private func js(_ script: String) async throws -> Any? {
        guard let webView = shell.visibleScreen?.webView?.webView else { return nil }
        return try await webView.callAsyncJavaScript(script, contentWorld: .page)
    }

    private func text(_ selector: String) async throws -> String? {
        try await js("return document.querySelector('\(selector)')?.textContent ?? null") as? String
    }

    private func tap(_ label: String) async throws {
        let found = try await js("const b = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('\(label)')); b?.click(); return !!b") as? Bool
        XCTAssertEqual(found, true, "no button \(label)")
    }

    private func waitVisible(_ url: String, line: UInt = #line) async throws {
        try await wait("visible \(url)", line: line) {
            shell.status.visibleURL == url && shell.status.screens.first { $0.isVisible }?.phase == .ready
                && shell.visibleScreen?.transitionCoordinator == nil
        }
    }

    private func screenshot(_ name: String) {
        let window = SceneDelegate.shared.window!
        let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
        let attachment = XCTAttachment(image: image)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let directory = ProcessInfo.processInfo.environment["SCREENSHOT_DIR"] {
            try? image.pngData()?.write(to: URL(filePath: directory).appending(path: "\(name).png"))
        }
    }

    private var stack: UINavigationController { shell.visibleScreen!.navigationController! }

    // MARK: Tests

    func testPushKeepsAnOldScreenAliveAndHibernatesDeeperOnes() async throws {
        try await start()
        screenshot("home")
        try await tap("アイテム 3")
        try await waitVisible("/items/3")
        XCTAssertEqual(shell.visibleScreen?.navigationItem.title, "アイテム 3")
        screenshot("item")
        XCTAssertEqual(shell.status.liveWebViews, 2)

        _ = try await js("document.querySelector('[name=memo]').value = 'hello'; window.scrollTo(0, 300)")
        // The page and the app measure from the bottom of the bars. The page's own scroll arrives late.
        let page = shell.visibleScreen!.webView!.webView.scrollView
        var seen: [String] = []
        for _ in 0..<200 where abs(page.contentOffset.y + page.adjustedContentInset.top - 300) >= 2 {
            let position = "offset \(page.contentOffset.y) inset \(page.adjustedContentInset.top) height \(page.contentSize.height) web \(try await js("return scrollY + '/' + visualViewport.offsetTop + '/' + document.documentElement.scrollHeight") ?? "-")"
            if seen.last != position { seen.append(position) }
            try await Task.sleep(for: .milliseconds(100))
        }
        XCTAssertEqual(page.contentOffset.y + page.adjustedContentInset.top, 300, accuracy: 2, "\(seen)")
        try await tap("次へ")
        try await waitVisible("/items/31")
        try await tap("次へ")
        try await waitVisible("/items/311")
        try await wait("hibernation") { shell.status.hibernatedScreens == 2 }
        XCTAssertEqual(shell.status.liveWebViews, 2)

        stack.popViewController(animated: true)
        try await waitVisible("/items/31")
        try await wait("restored below") { shell.status.screens.filter { $0.url == "/items/3" }.first?.phase == .ready }
        stack.popViewController(animated: true)
        try await waitVisible("/items/3")
        let memo = try await js("return document.querySelector('[name=memo]').value") as? String
        XCTAssertEqual(memo, "hello")
        let scroll = try await js("return window.scrollY") as? Double
        XCTAssertEqual(scroll ?? 0, 300, accuracy: 2)
        let log = try await text("#log")
        XCTAssertTrue(log?.hasPrefix("appear focus blur disappear") == true, log ?? "nil")
    }

    func testTheLanguageChangesEveryScreen() async throws {
        defer { UserDefaults.standard.removeObject(forKey: "AppleLanguages") }
        try await start()
        XCTAssertEqual(shell.language?.locale, "ja")
        shell.store["cart"] = 3
        shell.open(URL(string: "app:///items/5")!)
        try await waitVisible("/items/5")
        _ = try await js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        shell.open(URL(string: "app:///language")!)
        try await waitVisible("/language")

        try await tap("العربية")
        try await wait("Arabic page") { try await text("#locale") == "ar rtl ar" }
        try await waitVisible("/language")
        let page = try await js("return document.documentElement.dir + ' ' + document.documentElement.lang") as? String
        XCTAssertEqual(page, "rtl ar")
        XCTAssertEqual(shell.visibleScreen?.navigationItem.title, "اللغة")
        XCTAssertEqual(stack.tabBarItem.title, "الرئيسية")
        XCTAssertEqual(shell.strings.retry, "إعادة المحاولة")
        XCTAssertEqual(stack.traitCollection.layoutDirection, .rightToLeft)
        XCTAssertEqual(stack.view.effectiveUserInterfaceLayoutDirection, .rightToLeft)
        XCTAssertEqual(stack.navigationBar.effectiveUserInterfaceLayoutDirection, .rightToLeft)
        screenshot("arabic")

        let offsets = try await entryOffsets { try await self.tap("アイテム 1") }
        try await waitVisible("/items/1")
        XCTAssertTrue(offsets.contains { $0 < 0 } && !offsets.contains { $0 > 0 }, "comes from the left: \(offsets)")
        screenshot("arabic-item")
        stack.popViewController(animated: true)
        try await waitVisible("/language")
        stack.popViewController(animated: true)
        try await waitVisible("/items/5")
        let memo = try await js("return document.querySelector('[name=memo]').value + ' ' + document.documentElement.dir") as? String
        XCTAssertEqual(memo, "kept rtl")
        XCTAssertEqual(shell.store["cart"] as? Int, 3)

        // The next launch starts in it.
        try await start()
        XCTAssertEqual(shell.language?.chosen, "ar")
        screenshot("arabic-home")
        XCTAssertThrowsError(try shell.setLocale("xx"))
        try shell.setLocale(nil)
        try await wait("Japanese page") { try await js("return document.documentElement.dir") as? String == "ltr" }
        XCTAssertNil(shell.language?.chosen)
        XCTAssertEqual(stack.view.effectiveUserInterfaceLayoutDirection, .leftToRight)
    }

    /// Where the next screen is while it comes in, seen from the window.
    private func entryOffsets(_ open: () async throws -> Void) async throws -> [CGFloat] {
        let depth = stack.viewControllers.count
        let stack = stack
        let window = SceneDelegate.shared.window!
        try await open()
        try await wait("push") { stack.viewControllers.count > depth && stack.transitionCoordinator != nil }
        var offsets: [CGFloat] = []
        while stack.transitionCoordinator != nil {
            if let layer = stack.topViewController?.viewIfLoaded?.layer.presentation(), let root = window.layer.presentation(), stack.topViewController?.view.window != nil {
                offsets.append(layer.convert(CGPoint.zero, to: root).x.rounded())
            }
            try await Task.sleep(for: .milliseconds(8))
        }
        return offsets
    }

    /// The page fits the screen without the bars, so off screen there is nothing to scroll.
    func testShortPageKeepsItsPosition() async throws {
        try await start()
        shell.open(URL(string: "app:///short")!)
        try await waitVisible("/short")
        let position = { () -> CGFloat in
            let scrollView = self.shell.visibleScreen!.webView!.webView.scrollView
            return scrollView.contentOffset.y + scrollView.adjustedContentInset.top
        }
        // An untouched page is kept at its top, so this stands in for a finger that scrolls it.
        let page = shell.visibleScreen!.webView!.webView.scrollView
        page.delegate?.scrollViewWillBeginDragging?(page)
        _ = try await js("window.scrollTo(0, 60)")
        try await wait("scrolled") { abs(position() - 60) < 2 }
        try await tap("次へ")
        try await waitVisible("/items/1")
        try await Task.sleep(for: .milliseconds(500))
        stack.popViewController(animated: true)
        try await waitVisible("/short")
        try await Task.sleep(for: .milliseconds(1_000))
        XCTAssertEqual(position(), 60, accuracy: 2, "covered")

        try await tap("次へ")
        try await waitVisible("/items/1")
        try await tap("次へ")
        try await waitVisible("/items/11")
        try await wait("hibernation") { shell.status.hibernatedScreens == 2 }
        stack.popViewController(animated: true)
        try await waitVisible("/items/1")
        try await wait("restored below") { shell.status.screens.first { $0.url == "/short" }?.phase == .ready }
        stack.popViewController(animated: true)
        try await waitVisible("/short")
        try await Task.sleep(for: .milliseconds(1_000))
        XCTAssertEqual(position(), 60, accuracy: 2, "hibernated")
        let scroll = try await js("return window.scrollY") as? Double
        XCTAssertEqual(scroll ?? 0, 60, accuracy: 2)
    }

    /// On a slow device the restored page can still be growing when it is back on screen.
    func testLatePageKeepsItsPosition() async throws {
        try await start()
        shell.open(URL(string: "app:///short")!)
        try await waitVisible("/short")
        let page = shell.visibleScreen!.webView!.webView.scrollView
        page.delegate?.scrollViewWillBeginDragging?(page)
        _ = try await js("window.scrollTo(0, 60)")
        try await wait("scrolled") { abs(page.contentOffset.y + page.adjustedContentInset.top - 60) < 2 }
        try await tap("次へ")
        try await waitVisible("/items/1")
        try await tap("次へ")
        try await waitVisible("/items/11")
        try await wait("hibernation") { shell.status.hibernatedScreens == 2 }
        stack.popViewController(animated: true)
        try await waitVisible("/items/1")
        try await wait("restored below") { shell.status.screens.first { $0.url == "/short" }?.phase == .ready }
        let below = try XCTUnwrap(stack.viewControllers.dropLast().last as? WebScreenController)
        _ = try await below.webView!.webView.callAsyncJavaScript("document.querySelector('#root').style.cssText = 'height: 200px; overflow: hidden'", contentWorld: .page)
        stack.popViewController(animated: true)
        try await waitVisible("/short")
        try await Task.sleep(for: .milliseconds(1_000))
        _ = try await js("document.querySelector('#root').style.cssText = ''")
        let restored = shell.visibleScreen!.webView!.webView.scrollView
        try await wait("scrolled again", seconds: 10) { abs(restored.contentOffset.y + restored.adjustedContentInset.top - 60) < 2 }
        try await Task.sleep(for: .milliseconds(1_000))
        XCTAssertEqual(restored.contentOffset.y + restored.adjustedContentInset.top, 60, accuracy: 2)
    }

    func testPagesStartBelowTheBar() async throws {
        try await start()
        try await waitAtTop("/", minimumBar: 90)
        for url in ["/items/1", "/slow?delay=800", "/items/2"] {
            shell.open(URL(string: "app://\(url)")!)
            try await waitVisible(url)
            try await waitAtTop(url, minimumBar: 40)
        }
        try await shell.selectTab(id: shell.manifest.tabs[1].id)
        try await waitVisible("/settings")
        try await waitAtTop("/settings", minimumBar: 90)
    }

    /// Holds for a while, because WebKit reports its scroll position late.
    private func waitAtTop(_ url: String, minimumBar: CGFloat, line: UInt = #line) async throws {
        try await Task.sleep(for: .milliseconds(700))
        let scrollView = try XCTUnwrap(shell.visibleScreen?.webView?.webView.scrollView)
        let bar = stack.navigationBar.frame
        let state = "\(url): offset \(scrollView.contentOffset.y), inset \(scrollView.adjustedContentInset.top), bar \(bar)"
        XCTAssertEqual(scrollView.contentOffset.y, -scrollView.adjustedContentInset.top, accuracy: 1, state, line: line)
        XCTAssertEqual(scrollView.adjustedContentInset.top, bar.maxY, accuracy: 1, state, line: line)
        XCTAssertGreaterThan(bar.height, minimumBar, state, line: line)
    }

    func testSheetReturnsItsResult() async throws {
        try await start()
        try await tap("選ぶ")
        try await waitVisible("/pick")
        try await Task.sleep(for: .milliseconds(500))
        screenshot("sheet")
        try await tap("b")
        try await waitVisible("/")
        try await wait("result") { try await text("#picked") == "b" }
        let awaited = try await text("#awaited")
        XCTAssertEqual(awaited, "b")
        XCTAssertEqual(shell.status.screens.count, 2)
    }

    func testSheetTakesTheFocusOfTheScreenBelow() async throws {
        try await start()
        shell.open(URL(string: "app:///items/3")!)
        try await waitVisible("/items/3")
        shell.open(URL(string: "app:///pick")!)
        try await waitVisible("/pick")
        try await tap("b")
        try await waitVisible("/items/3")
        try await wait("focus again") { try await text("#log") == "appear focus blur focus" }
    }

    func testRestoredShellShowsTheSameScreens() async throws {
        try await start()
        shell.open(URL(string: "app:///items/5")!)
        try await waitVisible("/items/5")
        _ = try await js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        try await wait("state") { shell.visibleScreen?.state?.fields["memo"] as? String == "kept" }
        let activity = shell.stateRestorationActivity
        shell = SceneDelegate.shared.startShell(restoring: activity)
        try await waitVisible("/items/5")
        let memo = try await js("return document.querySelector('[name=memo]').value") as? String
        XCTAssertEqual(memo, "kept")
        stack.popViewController(animated: true)
        try await waitVisible("/")
    }

    func testRestoredShellShowsTheOpenModal() async throws {
        try await start()
        shell.open(URL(string: "app:///items/5")!)
        try await waitVisible("/items/5")
        shell.open(URL(string: "app:///pick")!)
        try await waitVisible("/pick")
        let activity = shell.stateRestorationActivity
        shell = SceneDelegate.shared.startShell(restoring: activity)
        try await waitVisible("/pick")
        XCTAssertEqual(shell.status.screens.count, 4)
        try await tap("a")
        try await waitVisible("/items/5")
    }

    func testClosingTwiceClosesOneScreen() async throws {
        try await start()
        shell.open(URL(string: "app:///items/1")!)
        try await waitVisible("/items/1")
        shell.open(URL(string: "app:///items/2")!)
        try await waitVisible("/items/2")
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        shell.close(screen)
        shell.close(screen)
        try await waitVisible("/items/1")
        XCTAssertEqual(stack.viewControllers.count, 2)
    }

    func testLeavingWhileTheNextScreenLoadsStaysOnTheScreenBelow() async throws {
        try await start { $0.readyTimeout = .seconds(5) }
        shell.open(URL(string: "app:///items/1")!)
        try await waitVisible("/items/1")
        let opener = try XCTUnwrap(shell.visibleScreen?.handle)
        let opening = Task { try await shell.open("/slow?delay=1500", from: opener) }
        try await Task.sleep(for: .milliseconds(200))
        shell.close(opener)
        let result = try await opening.value
        XCTAssertNil(result.screenId)
        try await waitVisible("/")
        XCTAssertEqual(shell.status.screens.count, 2)
    }

    func testLeavingWhileTheReplacementLoadsStaysOnTheScreenBelow() async throws {
        try await start { $0.readyTimeout = .seconds(5) }
        shell.open(URL(string: "app:///items/1")!)
        try await waitVisible("/items/1")
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        let replacing = Task { try await shell.replace(screen, url: "/slow?delay=1500") }
        try await Task.sleep(for: .milliseconds(200))
        shell.close(screen)
        _ = try await replacing.value
        try await Task.sleep(for: .milliseconds(500))
        try await waitVisible("/")
        XCTAssertEqual(shell.status.screens.map(\.url), ["/", "/settings"])
    }

    func testScreenCanRedirectAsSoonAsItIsDrawn() async throws {
        try await start()
        shell.open(URL(string: "app:///redirect")!)
        try await waitVisible("/items/7")
        XCTAssertEqual(stack.viewControllers.count, 2)
        stack.popViewController(animated: true)
        try await waitVisible("/")
    }

    func testDeepLinkSurvivesTheModalItArrivedOn() async throws {
        try await start { $0.readyTimeout = .seconds(5) }
        shell.open(URL(string: "app:///pick")!)
        try await waitVisible("/pick")
        let modal = try XCTUnwrap(shell.visibleScreen?.handle)
        shell.open(URL(string: "app:///slow?delay=1500")!)
        try await Task.sleep(for: .milliseconds(200))
        shell.close(modal)
        try await waitVisible("/slow?delay=1500")
        XCTAssertNil(shell.rootViewController.presentedViewController)
    }

    /// The page asks for the next dialog as soon as it has the answer of the last one.
    func testDialogsInARowAreAllShown() async throws {
        try await start()
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        let ui = shell.modules.ui
        let answer = Task {
            let date = try await ui.datePicker(DatePickerParams(mode: .date), from: screen)
            let choice = try await ui.alert(AlertParams(title: "確認", buttons: [AlertButton(id: "ok", title: "OK")]), from: screen)
            return (date.value, choice.id)
        }
        try await wait("date picker") { shell.topViewController is UINavigationController && !shell.topViewController.isBeingPresented }
        let picker = try XCTUnwrap(shell.topViewController as? UINavigationController)
        picker.topViewController?.navigationItem.rightBarButtonItem?.primaryAction?.performWithSender(nil, target: nil)
        try await wait("alert", seconds: 10) { shell.topViewController is UIAlertController && !shell.topViewController.isBeingPresented }
        shell.rootViewController.dismiss(animated: false)
        let (date, choice) = try await answer.value
        XCTAssertNotNil(date)
        XCTAssertNil(choice)
    }

    func testDialogsAtOnceAreAllShown() async throws {
        try await start()
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        for title in ["1", "2"] {
            Task { try await shell.modules.ui.alert(AlertParams(title: title, buttons: [AlertButton(id: "ok", title: "OK")]), from: screen) }
        }
        try await wait("both alerts", seconds: 10) { shell.topViewController.presentingViewController is UIAlertController && shell.topViewController is UIAlertController }
        shell.rootViewController.dismiss(animated: false)
    }

    func testAlertClosedByATabSwitchAnswersTheWeb() async throws {
        try await start()
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        let answer = Task { try await shell.modules.ui.alert(AlertParams(title: "確認", buttons: [AlertButton(id: "ok", title: "OK")]), from: screen) }
        try await wait("alert") { shell.topViewController is UIAlertController }
        try await Task.sleep(for: .milliseconds(500))
        try await shell.selectTab(id: shell.manifest.tabs[1].id)
        let result = try await answer.value
        XCTAssertNil(result.id)
        try await waitVisible("/settings")
    }

    /// VoiceOver skips views whose alpha is 0, also while they fade out later.
    /// Whatever closes a native dialog, the page that waits for it goes on.
    func testDialogsAlwaysAnswerTheWeb() async throws {
        try await start()
        let url = shell.status.visibleURL
        func call(_ module: String, _ method: String, _ params: String) async throws {
            _ = try await js("""
                window.answer = undefined;
                webkit.messageHandlers.mnwuiBridge.postMessage({ v: 1, kind: 'call', id: 't', module: '\(module)', method: '\(method)', params: \(params) })
                    .then((result) => { window.answer = result.ok ? 'ok' : result.error.code; });
            """)
        }
        for (module, method, params) in [("device", "share", "{ text: 'a' }"), ("device", "pickImage", "{ source: 'library' }")] {
            try await call(module, method, params)
            try await wait("\(method) opens") { shell.rootViewController.presentedViewController.map { !$0.isBeingPresented } ?? false }
            shell.rootViewController.dismiss(animated: false)
            try await wait("\(method) answers", seconds: 10) { try await js("return window.answer") as? String == "ok" }
        }
        try await call("ui", "menu", "{ items: [], anchor: { x: 0, y: 0, width: 40, height: 40 } }")
        try await wait("an empty menu answers", seconds: 10) { try await js("return window.answer") as? String == "ok" }
        try await call("device", "pickImage", "{ source: 'library', maxSize: 0 }")
        try await wait("bad params", seconds: 10) { try await js("return window.answer") as? String == "bad_params" }
        XCTAssertEqual(shell.status.visibleURL, url)
    }

    func testToastIsVisibleToVoiceOver() async throws {
        try await start()
        let window = SceneDelegate.shared.window!
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        try await shell.modules.ui.toast(ToastParams(message: "保存しました"), from: screen)
        let toast = try XCTUnwrap(window.subviews.compactMap { $0 as? UIVisualEffectView }.last)
        XCTAssertEqual(toast.alpha, 1)
        try await wait("gone") { toast.superview == nil }
    }

    func testForcedTokenRefreshDoesNotJoinAnUnforcedOne() async throws {
        let session = SlowSession()
        try await start { $0.session = session }
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        let token = { (force: Bool) in Task { try await self.shell.modules.session.getAccessToken(AccessTokenParams(forceRefresh: force), from: screen).token } }
        let requests = [token(false), token(false), token(true), token(true)]
        var tokens: [String?] = []
        for request in requests { tokens.append(try await request.value) }
        XCTAssertEqual(tokens, ["cached", "cached", "fresh", "fresh"])
        XCTAssertEqual(session.calls, [false, true])
    }

    func testBackGuardAsksTheWeb() async throws {
        try await start()
        shell.open(URL(string: "app:///edit")!)
        try await waitVisible("/edit")
        let action = try XCTUnwrap(shell.visibleScreen?.navigationItem.backAction)
        action.performWithSender(nil, target: nil)
        try await wait("first refusal") { try await text("#asked") == "1" }
        XCTAssertEqual(shell.status.visibleURL, "/edit")
        action.performWithSender(nil, target: nil)
        try await waitVisible("/")
    }

    func testSlowScreenIsPushedOnTimeout() async throws {
        try await start()
        let url = "/slow?delay=1500"
        shell.open(URL(string: "app://\(url)")!)
        try await waitVisible(url)
        let metrics = SceneDelegate.shared.metrics.filter { $0.fields["url"] as? String == url }
        XCTAssertEqual(metrics.map(\.name), ["push", "screen.render"])
        XCTAssertEqual(metrics.first?.fields["via"] as? String, "timeout")
        let content = try await text("#slow")
        XCTAssertEqual(content, "done")
    }

    func testFailedScreenCanBeRetried() async throws {
        try await start()
        shell.open(URL(string: "app:///broken")!)
        try await wait("failed") { shell.visibleScreen?.phase == .failed }
        try await wait("pushed") { shell.visibleScreen?.transitionCoordinator == nil }
        try await Task.sleep(for: .milliseconds(500))
        XCTAssertEqual(shell.visibleScreen?.phase, .failed, "stays failed until the user retries")
        XCTAssertEqual(SceneDelegate.shared.metrics.filter { $0.name == "screen.failed" && $0.fields["url"] as? String == "/broken" }.count, 1)
        screenshot("error")
        shell.store["fixed"] = true
        shell.visibleScreen?.load()
        try await waitVisible("/broken")
        let content = try await text("#fixed")
        XCTAssertEqual(content, "ok")
    }

    func testDataAndWritesOutliveTheAppUntilTheUserChanges() async throws {
        let open = { [self] in shell.open(URL(string: "app:///offline")!) }
        try await start()
        shell.sessionChanged(loggedIn: false)
        shell.store["reachable"] = true
        open()
        try await waitVisible("/offline")
        try await tap("書く")
        try await wait("sent") { try await text("#notes") == "n1" }

        // The app starts again without a connection.
        try await start()
        open()
        try await waitVisible("/offline")
        let saved = try await text("#notes")
        XCTAssertEqual(saved, "n1")
        try await tap("書く")
        try await wait("waiting") { try await text("#waiting") == "n2" }

        // The next launch has one, and any screen sends what waits.
        try await start { $0.session = SlowSession() }
        shell.store["reachable"] = true
        try await wait("sent by the first screen") { shell.store["notes"] as? [String] == ["n2"] }

        try await start()
        shell.sessionChanged(loggedIn: false)
        try await start()
        open()
        try await wait("nothing is left") { shell.status.screens.first { $0.isVisible }?.phase == .failed }
        shell.store["reachable"] = true
        shell.connectivity.onChange(true)
        try await waitVisible("/offline")
    }

    func testSharedStateReachesLiveScreens() async throws {
        try await start()
        try await tap("アイテム 1")
        try await waitVisible("/items/1")
        let button = try XCTUnwrap(shell.visibleScreen?.navigationItem.rightBarButtonItems?.first)
        button.primaryAction?.performWithSender(nil, target: nil)
        try await wait("own update") { try await text("#cart") == "1" }
        XCTAssertEqual(shell.store["cart"] as? Int, 1)
        stack.popViewController(animated: true)
        try await waitVisible("/")
        try await wait("other screen") { try await text("#cart") == "1" }
    }

    func testReplaceKeepsTheStackDepth() async throws {
        try await start()
        try await tap("アイテム 1")
        try await waitVisible("/items/1")
        try await tap("差し替え")
        try await waitVisible("/items/999")
        XCTAssertEqual(stack.viewControllers.count, 2)
        stack.popViewController(animated: true)
        try await waitVisible("/")
    }

    func testTabsAreDrawnOnFirstSelection() async throws {
        try await start {
            $0.nativeScreens["about"] = { _ in UIViewController() }
            $0.readyTimeout = .seconds(5)
        }
        XCTAssertEqual(shell.status.screens.map(\.phase), [.ready, .idle])
        let change = Task { try await shell.selectTab(id: "settings") }
        try await wait("drawing") { shell.status.screens[1].phase == .loading }
        XCTAssertEqual(shell.status.visibleURL, "/", "the tab changed before it was drawn")
        try await change.value
        try await waitVisible("/settings")
        screenshot("settings")
        try await tap("このアプリについて")
        try await wait("native screen") { shell.status.screens.last { $0.isVisible }?.phase == .native }
        shell.open(URL(string: "app:///")!)
        try await waitVisible("/")
    }

    /// WebKit gives up the drawn page of a hidden tab, and a busy page draws it again late.
    func testATabIsNeverEmptyWhenItComesBack() async throws {
        try await start()
        try await waitVisible("/")
        try await Task.sleep(for: .milliseconds(1_000))
        XCTAssertGreaterThan(textPixels(), 100)
        let home = try XCTUnwrap(shell.visibleScreen?.webView?.webView)
        defer { UIView.setAnimationsEnabled(true) }
        // The system fades from one tab to the other, and text is grey while it does.
        for isAnimated in [true, false] {
            try await shell.selectTab(id: shell.manifest.tabs[1].id)
            try await waitVisible("/settings")
            // Without text here too, the start of the fade would show none.
            _ = try await js("""
            document.querySelector('#filler')?.remove();
            const filler = document.body.appendChild(document.createElement('p'));
            filler.id = 'filler';
            filler.textContent = '設定 '.repeat(2000);
            """)
            try await Task.sleep(for: .milliseconds(6_000))
            XCTAssertGreaterThan(textPixels(), 100)

            keepBusy(home)
            UIView.setAnimationsEnabled(isAnimated)
            try await shell.selectTab(id: shell.manifest.tabs[0].id)
            XCTAssertEqual(shell.status.visibleURL, "/")
            try await expectText(darkerThan: isAnimated ? 180 : 100)
            UIView.setAnimationsEnabled(true)
        }
    }

    func testAScreenIsNeverEmptyWhenItIsUncovered() async throws {
        try await start()
        try await waitVisible("/")
        let home = try XCTUnwrap(shell.visibleScreen?.webView?.webView)
        // A second round, because the first one must not leave an old look behind.
        for _ in 0..<2 {
            try await tap("アイテム 1")
            try await waitVisible("/items/1")
            try await Task.sleep(for: .milliseconds(6_000))
            keepBusy(home)
            stack.popViewController(animated: false)
            XCTAssertEqual(shell.status.visibleURL, "/")
            try await expectText()
        }
    }

    private func keepBusy(_ webView: WKWebView) {
        webView.evaluateJavaScript("for (const end = Date.now() + 2000; Date.now() < end;) {}", completionHandler: nil)
    }

    /// For longer than `keepBusy` lasts.
    private func expectText(darkerThan limit: UInt8 = 100, line: UInt = #line) async throws {
        var seen: [Int] = []
        for _ in 0..<30 {
            try await Task.sleep(for: .milliseconds(100))
            seen.append(textPixels(darkerThan: limit))
        }
        XCTAssertGreaterThan(seen.min() ?? 0, 100, "darker than \(limit): \(seen)", line: line)
    }

    /// Dark pixels in the middle of the screen, away from the bars.
    private func textPixels(darkerThan limit: UInt8 = 100) -> Int {
        let window = SceneDelegate.shared.window!
        let area = window.bounds.insetBy(dx: 0, dy: window.bounds.height * 0.3)
        let width = Int(area.width), height = Int(area.height)
        var pixels = [UInt8](repeating: 255, count: width * height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(size: area.size, format: format).image { _ in
            window.drawHierarchy(in: window.bounds.offsetBy(dx: 0, dy: -area.minY), afterScreenUpdates: false)
        }
        pixels.withUnsafeMutableBytes { buffer in
            let context = CGContext(
                data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
                space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue
            )
            context?.draw(image.cgImage!, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        return pixels.count { $0 < limit }
    }

    func testClosedScreenGivesItsWebViewToTheNextOne() async throws {
        try await start()
        try await tap("アイテム 5")
        try await waitVisible("/items/5")
        _ = try await js("document.querySelector('[name=memo]').value = 'mine'; sessionStorage.setItem('k', 'mine'); window.scrollTo(0, 300)")
        let old = try XCTUnwrap(shell.visibleScreen?.webView)
        XCTAssertNotNil(old.webView.scrollView.refreshControl)
        shell.pool.capacity = 3 // More than are warm by now, so the pool has a use for it.
        stack.popViewController(animated: false)
        try await waitVisible("/")
        try await wait("reused spare") { old.state == .warm }
        XCTAssertNil(old.webView.scrollView.refreshControl)

        try await tap("アイテム 7")
        try await waitVisible("/items/7")
        XCTAssertTrue(shell.visibleScreen?.webView === old)
        let left = try await js("return [document.querySelector('[name=memo]').value, sessionStorage.getItem('k'), window.scrollY < 100].join()") as? String
        XCTAssertEqual(left, ",,true")
        try await wait("trimmed") { shell.status.spareWebViews == 3 }
    }

    func testStateSurvivesReuseWhileGoingDeeperFast() async throws {
        try await start()
        for id in 1...4 {
            shell.open(URL(string: "app:///items/\(id)")!)
            try await waitVisible("/items/\(id)")
            _ = try await js("document.querySelector('[name=memo]').value = 'memo \(id)'")
        }
        for id in (1...3).reversed() {
            stack.popViewController(animated: false)
            try await waitVisible("/items/\(id)")
            let memo = try await js("return document.querySelector('[name=memo]').value") as? String
            XCTAssertEqual(memo, "memo \(id)")
        }
    }

    func testKilledProcessComesBackWithItsState() async throws {
        try await start()
        try await tap("アイテム 5")
        try await waitVisible("/items/5")
        _ = try await js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        try await Task.sleep(for: .milliseconds(500))
        let old = shell.visibleScreen?.webView?.id
        shell.debug.killVisibleWebView()
        try await wait("a new WebView") { shell.visibleScreen?.webView.map { $0.id != old } == true }
        try await waitVisible("/items/5")
        let memo = try await js("return document.querySelector('[name=memo]').value") as? String
        XCTAssertEqual(memo, "kept")
    }

    func testReloadedPageComesBackWithItsState() async throws {
        try await start()
        try await tap("アイテム 5")
        try await waitVisible("/items/5")
        _ = try await js("const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        try await Task.sleep(for: .milliseconds(500))
        shell.visibleScreen?.webView?.webView.evaluateJavaScript("location.reload()", completionHandler: nil)
        try await wait("recovery") { SceneDelegate.shared.metrics.contains { $0.name == "screen.recover" } }
        try await waitVisible("/items/5")
        let memo = try await js("return document.querySelector('[name=memo]').value") as? String
        XCTAssertEqual(memo, "kept")
    }

    /// Links and forms that the runtime knows nothing about, as a library may bring them.
    func testPlainLinksAndFormsKeepTheRuntime() async throws {
        try await start()
        let add = "const at = document.querySelector('#root');"
        _ = try await js("\(add) at.insertAdjacentHTML('beforeend', '<form><input name=q><button>send</button></form>'); at.querySelector('form button').click()")
        try await Task.sleep(for: .seconds(1))
        let cart = try await text("#cart")
        XCTAssertEqual(cart, "0", "the form replaced the page")
        XCTAssertFalse(SceneDelegate.shared.metrics.contains { $0.name == "screen.recover" })
        _ = try await js("\(add) at.insertAdjacentHTML('beforeend', '<a id=plain href=\"/items/7?from=link\">7</a>'); at.querySelector('#plain').click()")
        try await waitVisible("/items/7?from=link")
        XCTAssertEqual(shell.visibleScreen?.navigationItem.title, "アイテム 7")
        stack.popViewController(animated: true)
        try await waitVisible("/")
    }

    func testFormsCannotTakeThePageElsewhere() async throws {
        try await start()
        _ = try await js("document.body.insertAdjacentHTML('beforeend', '<form id=out method=post action=\"nobody:opens-this\"><input name=q></form>'); document.querySelector('#out').submit()")
        try await Task.sleep(for: .seconds(1))
        let (origin, cart) = (try await js("return location.protocol + '//' + location.host") as? String, try await text("#cart"))
        XCTAssertEqual(origin, "mnwui://app")
        XCTAssertEqual(cart, "0")
    }

    /// The screen asked for its data as the user who has left since.
    func testDataOfTheLastUserIsNotShared() async throws {
        try await start()
        let share = { (hash: String) in
            _ = try await self.js("""
            await window.webkit.messageHandlers.mnwuiBridge.postMessage({
                v: 1, kind: 'call', id: 't', module: 'store', method: 'setQuery', params: { hash: '\(hash)', data: '1', updatedAt: 1 }
            })
            """)
        }
        try await share("before")
        XCTAssertNotNil(shell.store.query("before"))
        let url = "/slow?delay=hold"
        shell.open(URL(string: "app://\(url)")!)
        try await wait("the push of the slow screen") { shell.status.visibleURL == url && shell.visibleScreen?.webView != nil }
        shell.sessionChanged(loggedIn: true)
        XCTAssertNil(shell.store.query("before"))
        try await share("late")
        XCTAssertEqual(shell.visibleScreen?.phase, .loading)
        XCTAssertNil(shell.store.query("late"))
        let page = shell.visibleScreen!.handle
        do {
            try await shell.modules.outbox.add(PendingWrite(id: "late", name: "note", data: "1", createdAt: 1), from: page)
            XCTFail("a write of the last user was kept")
        } catch { XCTAssertEqual((error as? BridgeError)?.code, "session_changed") }
        _ = try await js("window.released = true")
        try await waitVisible(url)
        try await share("after")
        XCTAssertNotNil(shell.store.query("after"))
    }

    func testMemoryWarningKeepsOnlyTheVisibleScreen() async throws {
        try await start()
        try await tap("アイテム 5")
        try await waitVisible("/items/5")
        shell.debug.simulateMemoryWarning()
        XCTAssertEqual(shell.status.spareWebViews, 0)
        try await wait("hibernation") { shell.status.liveWebViews == 1 }
        stack.popViewController(animated: true)
        try await waitVisible("/")
    }

    func testClosedScreensAreFreed() async throws {
        try await start()
        weak var pushed: UIViewController?
        weak var modal: UIViewController?
        shell.open(URL(string: "app:///items/1")!)
        try await waitVisible("/items/1")
        pushed = shell.visibleScreen
        shell.open(URL(string: "app:///pick")!)
        try await waitVisible("/pick")
        modal = shell.visibleScreen?.navigationController
        shell.close(shell.visibleScreen!.handle)
        try await waitVisible("/items/1")
        shell.close(shell.visibleScreen!.handle)
        try await waitVisible("/")
        // UIKit lets go of the last transition with the next one.
        shell.open(URL(string: "app:///items/2")!)
        try await waitVisible("/items/2")
        try await wait("freed", seconds: 10) { pushed == nil && modal == nil }
    }

    func testRotationFitsEveryScreen() async throws {
        try await start()
        try await tap("アイテム 1")
        try await waitVisible("/items/1")
        try await tap("次へ")
        try await waitVisible("/items/11")
        let window = SceneDelegate.shared.window!
        let scene = window.windowScene!
        defer { window.frame = scene.coordinateSpace.bounds }
        func rotate(_ orientation: UIInterfaceOrientationMask, _ isDone: @escaping (CGSize) -> Bool) async throws {
            if UIDevice.current.userInterfaceIdiom == .pad {
                // iPadOS refuses to turn an app that runs in a window, so the window takes the turned size.
                let full = scene.coordinateSpace.bounds.size
                let size = orientation == .portrait ? full : CGSize(width: full.height, height: full.width)
                window.frame = CGRect(origin: .zero, size: size)
            } else {
                scene.requestGeometryUpdate(.iOS(interfaceOrientations: orientation)) { XCTFail("\($0)") }
            }
            try await wait("rotation") { isDone(SceneDelegate.shared.window!.bounds.size) && shell.visibleScreen?.view.window != nil }
        }
        func assertFits(_ line: UInt = #line) async throws {
            try await wait("the page fits", seconds: 10, line: line) {
                let width = try await js("return innerWidth") as? Double
                return width == shell.visibleScreen.map { $0.view.bounds.width - $0.webView!.webView.scrollView.adjustedContentInset.left - $0.webView!.webView.scrollView.adjustedContentInset.right }
                    && shell.visibleScreen?.webView?.webView.frame == shell.visibleScreen?.view.bounds
            }
        }
        try await rotate(.landscapeRight) { $0.width > $0.height }
        try await assertFits()
        screenshot("landscape")
        stack.popViewController(animated: true)
        try await waitVisible("/items/1")
        try await assertFits()
        try await rotate(.portrait) { $0.width < $0.height }
        try await assertFits()
        stack.popViewController(animated: true)
        try await waitVisible("/")
        try await assertFits()
    }

    /// Gives the window the size it has next to another app, and the size class that comes with it.
    private func resizeWindow(width: CGFloat?) async throws {
        let window = SceneDelegate.shared.window!
        let full = window.windowScene!.coordinateSpace.bounds
        window.frame = CGRect(x: 0, y: 0, width: width ?? full.width, height: full.height)
        if width == nil { window.traitOverrides.remove(UITraitHorizontalSizeClass.self) } else { window.traitOverrides.horizontalSizeClass = .compact }
        var seen = ""
        let deadline = Date().addingTimeInterval(10)
        while true {
            let web = try XCTUnwrap(shell.visibleScreen?.webView?.webView)
            let inset = web.scrollView.adjustedContentInset
            let inner = try await js("return innerWidth") as? Double ?? 0
            seen = "window \(window.bounds.width), view \(web.bounds.width), insets \(inset.left) \(inset.right), page \(inner)"
            // The page counts whole pixels.
            if web.bounds.width <= window.bounds.width, abs(inner - (web.bounds.width - inset.left - inset.right)) < 1 { break }
            guard Date() < deadline else { return XCTFail("the page does not fit: \(seen)") }
            try await Task.sleep(for: .milliseconds(50))
        }
        try await Task.sleep(for: .seconds(1))
    }

    func testResizedWindowKeepsThePageAsItIs() async throws {
        try await start()
        defer {
            let window = SceneDelegate.shared.window!
            window.traitOverrides.remove(UITraitHorizontalSizeClass.self)
            window.frame = window.windowScene!.coordinateSpace.bounds
        }
        shell.open(URL(string: "app:///items/5")!)
        try await waitVisible("/items/5")
        shell.open(URL(string: "app:///article")!)
        try await waitVisible("/article")
        let page = shell.visibleScreen!.webView!.webView
        page.scrollView.delegate?.scrollViewWillBeginDragging?(page.scrollView)
        // The middle, because the end of the page stays at the end, whatever is at the top then.
        _ = try await js("scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2)")
        try await wait("scrolled") { page.scrollView.contentOffset.y > 1000 }
        try await Task.sleep(for: .milliseconds(500))
        let top = "return [...document.querySelectorAll('p')].findIndex((p) => p.getBoundingClientRect().bottom > 1)"
        let read = try await js(top) as? Int
        let paragraph = try XCTUnwrap(read)
        let full = SceneDelegate.shared.window!.bounds.width
        let narrow = (full * 0.6).rounded()
        // What happened to the page, for the message of a failure.
        _ = try await js("""
        window.moves = [];
        for (const type of ['scroll', 'resize']) addEventListener(type, () => moves.push(
          `${Math.round(performance.now())} ${type} y${Math.round(scrollY)} ${innerWidth}x${innerHeight}`));
        """)
        for width in [narrow, nil, (full * 0.8).rounded(), nil] as [CGFloat?] {
            _ = try await js("moves.length = 0")
            try await resizeWindow(width: width)
            // A slow simulator lays the page out late.
            var seen: [Int] = []
            for _ in 0..<25 {
                let now = try await js(top) as? Int
                seen.append(now ?? -1)
                if abs(seen.last! - paragraph) <= 1 { break }
                try await Task.sleep(for: .milliseconds(200))
            }
            if abs(seen.last! - paragraph) > 1 {
                let moves = try await js("return Math.round(performance.now()) + ': ' + moves.join(', ')")
                XCTFail("paragraph \(paragraph) at the top became \(seen) at \(width ?? full), insets \(page.scrollView.adjustedContentInset), \(moves ?? "")")
            }
            XCTAssertTrue(shell.visibleScreen?.webView?.webView === page)
        }
        try await resizeWindow(width: narrow)
        screenshot("narrow")
        stack.popViewController(animated: true)
        try await waitVisible("/items/5")
        // Nothing told the shell about this text, so only the page itself has it.
        _ = try await js("document.querySelector('[name=memo]').value = 'typed'")
        try await resizeWindow(width: nil)
        let memo = try await js("return document.querySelector('[name=memo]').value") as? String
        XCTAssertEqual(memo, "typed")
        screenshot("wide")
    }

    func testChoicesOpenAtEverySize() async throws {
        try await start()
        let screen = try XCTUnwrap(shell.visibleScreen?.handle)
        let items = [MenuItem(id: "a", title: "A")]
        for anchor in [nil, Rect(x: 20, y: 40, width: 100, height: 40)] {
            let answer = Task { try await shell.modules.ui.actionSheet(MenuParams(items: items, anchor: anchor), from: screen) }
            try await wait("action sheet") { shell.topViewController is UIAlertController }
            try await Task.sleep(for: .milliseconds(500))
            shell.topViewController.dismiss(animated: false)
            let result = try await answer.value
            XCTAssertNil(result.id)
        }
        let shared = Task { try await shell.modules.device.share(ShareParams(text: "hello"), from: screen) }
        try await wait("share sheet") { shell.topViewController is UIActivityViewController }
        try await Task.sleep(for: .milliseconds(500))
        shell.topViewController.dismiss(animated: false)
        shared.cancel()
    }

    func testUnknownURLShowsAnErrorScreen() async throws {
        try await start()
        shell.open(URL(string: "app:///nowhere")!)
        try await wait("failed") { shell.status.visibleURL == "/nowhere" && shell.visibleScreen?.phase == .failed }
        try await wait("transition") { shell.visibleScreen?.transitionCoordinator == nil }
        stack.popViewController(animated: true)
        try await waitVisible("/")
    }

    /// Players read media in parts, and seek only when the server can answer for a part.
    func testMediaInTheBundleCanSeek() async throws {
        try await start()
        _ = try await js("""
                const audio = window.audio = new Audio('/tone.wav');
                audio.onloadedmetadata = () => { audio.currentTime = 1.5; };
                audio.onseeked = () => { window.heard = audio.currentTime + '/' + audio.duration; };
                audio.onerror = () => { window.heard = 'error ' + audio.error.message; };
                audio.preload = 'auto'; audio.load();
                fetch('/tone.wav', { headers: { Range: 'bytes=0-3' } }).then(async (r) => { window.part = r.status + ' ' + r.headers.get('content-range') + ' ' + await r.text(); });
            """)
        try await wait("seeked", seconds: 20) { try await js("return window.heard && window.part") != nil }
        let heard = try await js("return window.heard") as? String
        XCTAssertEqual(heard, "1.5/2")
        let part = try await js("return window.part") as? String
        XCTAssertEqual(part, "206 bytes 0-3/16044 RIFF")
    }

    func testBrowserDialogsAreNative() async throws {
        try await start()
        let answers: [(script: String, button: Int, expected: String)] = [
            ("alert('a')", 0, "undefined"), ("confirm('b')", 1, "true"), ("confirm('b')", 0, "false"), ("prompt('c', 'd')", 1, "d"),
        ]
        for (script, button, expected) in answers {
            // Not awaited: the page answers nothing while its dialog is open.
            shell.visibleScreen?.webView?.webView.evaluateJavaScript("window.said = undefined; setTimeout(() => { window.said = String(\(script)); }, 100); 0", completionHandler: nil)
            // The first keyboard of a busy simulator takes more than 10 seconds, and the prompt waits for it.
            try await wait("dialog of \(script)", seconds: 60) { (shell.topViewController as? UIAlertController).map { !$0.isBeingPresented } ?? false }
            let alert = try XCTUnwrap(shell.topViewController as? UIAlertController)
            XCTAssertEqual(alert.message, String(script.split(separator: "'")[1]))
            let action = alert.actions[button]
            typealias Handler = @convention(block) (UIAlertAction) -> Void
            let handler = unsafeBitCast(action.value(forKey: "handler") as AnyObject, to: Handler.self)
            await withCheckedContinuation { done in alert.dismiss(animated: false) { done.resume() } }
            handler(action)
            try await wait("answer of \(script)", seconds: 10) { try await js("return window.said") as? String == expected }
        }
    }

    func testKeyboardHasNoFormBar() async throws {
        try await start()
        let contentView = shell.visibleScreen?.webView?.webView.scrollView.subviews.first { "\(type(of: $0))" == "WKContentView" }
        XCTAssertNotNil(contentView)
        XCTAssertNil(contentView?.inputAccessoryView)
    }

    func testOnlyTheVisibleScreenScrollsToTheTop() async throws {
        try await start()
        try await tap("アイテム 1")
        try await waitVisible("/items/1")
        try await wait("a spare") { shell.status.warmSpareWebViews == 1 }
        func scrollViews(_ view: UIView) -> [UIScrollView] {
            ((view as? WKWebView)?.scrollView).map { [$0] } ?? view.subviews.flatMap(scrollViews)
        }
        let asking = scrollViews(SceneDelegate.shared.window!).filter(\.scrollsToTop)
        XCTAssertEqual(asking, [shell.visibleScreen!.webView!.webView.scrollView])
    }

    // MARK: Dev server

    /// tools/dev-server.mjs, which the workflow starts.
    private static let devServer = URL(string: "http://localhost:5199")!

    private func edit(_ file: String, _ from: String, _ to: String) async throws {
        try await post("__test/edit", ["file": file, "from": from, "to": to])
    }

    private func post(_ path: String, _ body: [String: String] = [:]) async throws {
        var request = URLRequest(url: Self.devServer.appending(path: path))
        request.httpMethod = "POST"
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, String(decoding: data, as: UTF8.self))
    }

    private func startOnDevServer() async throws {
        try await post("__test/reset")
        try await start { $0.devServer = Self.devServer }
    }

    private func errorWindow() async throws -> String? {
        try await js("return document.querySelector('mnwui-error-overlay')?.shadowRoot.querySelector('.window').textContent ?? null") as? String
    }

    func testDevServerChangesTheScreenInPlace() async throws {
        try await startOnDevServer()
        try await tap("アイテム 3")
        try await waitVisible("/items/3")
        _ = try await js("window.isSamePage = true; const m = document.querySelector('[name=memo]'); m.value = 'kept'; m.dispatchEvent(new Event('input', { bubbles: true }))")
        try await edit("src/screens/item.tsx", ">カート<", ">かご<")
        try await wait("change") { try await text("#root")?.contains("かご") == true }

        try await edit("src/screens/item.tsx", "const nav = useNavigation();", "const nav = useNavigation(); JSON.parse('{');")
        try await wait("error window") { try await errorWindow()?.contains("item.tsx:11") == true }
        screenshot("dev-error")
        try await edit("src/screens/item.tsx", " JSON.parse('{');", "")
        try await wait("fixed") { try await errorWindow() == nil }
        let kept = try await js("return window.isSamePage + ' ' + document.querySelector('[name=memo]').value") as? String
        XCTAssertEqual(kept, "true kept")
        XCTAssertEqual(shell.visibleScreen?.phase, .ready)
        try await post("__test/reset")
    }

    func testDevServerChangesRoutesAndHearsAboutTheStacks() async throws {
        try await startOnDevServer()
        try await edit("src/screens/short.tsx", "options:", "presentation: 'modal', options:")
        try await wait("new routes") { shell.routes.match("/short")?.route.presentation == .modal }
        shell.open(URL(string: "app:///short")!)
        try await waitVisible("/short")
        XCTAssertEqual(shell.status.screens.last?.presentation, .modal)

        try await wait("report") {
            // The stream never ends, so without a report the read runs into its timeout.
            let request = URLRequest(url: Self.devServer.appending(path: "__mnwui/dev/events"), timeoutInterval: 2)
            guard let (bytes, _) = try? await URLSession.shared.bytes(for: request) else { return false }
            var lines = bytes.lines.makeAsyncIterator()
            while let line = try? await lines.next() {
                if line.contains(#""type":"status""#), line.contains("iOS") { return line.contains(#""url":"/short""#) }
            }
            return false
        }
        try await post("__test/reset")
    }

    func testDevServerMayReloadThePageAgainAndAgain() async throws {
        try await startOnDevServer()
        try await tap("アイテム 3")
        try await waitVisible("/items/3")
        for reload in 1...5 {
            let recovered = { SceneDelegate.shared.metrics.filter { $0.name == "screen.recover" && $0.fields["url"] as? String == "/items/3" }.count }
            shell.visibleScreen?.webView?.webView.evaluateJavaScript("location.reload()", completionHandler: nil)
            try await wait("reload \(reload)") { recovered() >= reload }
            try await waitVisible("/items/3")
        }
        // A picked image is not on the origin of the dev server.
        let image = UIGraphicsImageRenderer(size: CGSize(width: 3, height: 2)).pngData { $0.fill(CGRect(x: 0, y: 0, width: 3, height: 2)) }
        let url = try shell.environment.assets.publish(image, extension: "png")
        let width = try await js("const i = new Image(); i.src = '\(url)'; await i.decode(); return i.naturalWidth") as? Double
        XCTAssertGreaterThan(width ?? 0, 0)
    }

    func testMissingDevServerSaysWhere() async throws {
        try await wait("scene") { SceneDelegate.shared != nil }
        shell = SceneDelegate.shared.startShell { $0.devServer = URL(string: "http://localhost:5198")! }
        try await wait("failed") { shell.visibleScreen?.phase == .failed }
        screenshot("dev-server-missing")
        let failed = SceneDelegate.shared.metrics.first { $0.name == "screen.failed" }
        XCTAssertTrue((failed?.fields["message"] as? String)?.contains("localhost:5198") == true, "\(failed?.fields ?? [:])")
    }

    func testBridgeRejectsOtherOrigins() {
        let origin = WebOrigin.bundle
        XCTAssertTrue(origin.contains(URL(string: "mnwui://app/assets/a.js")!))
        XCTAssertFalse(origin.contains(URL(string: "https://app/")!))
        XCTAssertFalse(origin.contains(URL(string: "mnwui://evil/")!))
    }
}

@MainActor
private final class SlowSession: SessionProvider {
    private(set) var calls: [Bool] = []

    func accessToken(forceRefresh: Bool) async throws -> AccessToken {
        calls.append(forceRefresh)
        try await Task.sleep(for: .milliseconds(300))
        return AccessToken(token: forceRefresh ? "fresh" : "cached")
    }

    func login(from viewController: UIViewController) async throws -> Bool { true }
    func logout() async throws {}
}
