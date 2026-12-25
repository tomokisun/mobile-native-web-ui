@testable import MNWUI
@testable import TestHost
import XCTest

/// Drives the real shell and WebViews with the bundle in integration/web.
@MainActor
final class ShellTests: XCTestCase {
    private var shell: Shell!

    private func start(_ customize: (inout ShellConfiguration) -> Void = { _ in }) async throws {
        try await wait("scene") { SceneDelegate.shared != nil }
        shell = SceneDelegate.shared.startShell(customize)
        try await wait("first screen") { self.shell.status.screens.first?.phase == .ready }
    }

    // MARK: Helpers

    private func wait(_ what: String, seconds: Double = 20, line: UInt = #line, _ condition: () async throws -> Bool) async throws {
        let deadline = Date().addingTimeInterval(seconds)
        while Date() < deadline {
            if try await condition() { return }
            try await Task.sleep(for: .milliseconds(30))
        }
        let status = SceneDelegate.shared == nil || shell == nil ? "-" : "\(shell.status)"
        XCTFail("timed out: \(what)\n\(status)\n\(SceneDelegate.shared.metrics.suffix(12).map { "\($0.name) \($0.fields)" }.joined(separator: "\n"))", line: line)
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
        try await wait("state") { shell.visibleScreen?.state != nil }
        try await Task.sleep(for: .milliseconds(500))
        let activity = shell.stateRestorationActivity
        shell = SceneDelegate.shared.startShell(restoring: activity)
        try await waitVisible("/items/5")
        let memo = try await js("return document.querySelector('[name=memo]').value") as? String
        XCTAssertEqual(memo, "kept")
        stack.popViewController(animated: true)
        try await waitVisible("/")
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
        let started = Date()
        shell.open(URL(string: "app:///slow?delay=1500")!)
        try await wait("pushed") { shell.status.visibleURL == "/slow?delay=1500" }
        XCTAssertLessThan(Date().timeIntervalSince(started), 1.2)
        XCTAssertEqual(shell.visibleScreen?.phase, .loading)
        XCTAssertEqual(SceneDelegate.shared.metrics.last { $0.name == "push" }?.fields["via"] as? String, "timeout")
        try await waitVisible("/slow?delay=1500")
        let content = try await text("#slow")
        XCTAssertEqual(content, "done")
    }

    func testFailedScreenCanBeRetried() async throws {
        try await start()
        shell.open(URL(string: "app:///broken")!)
        try await wait("failed") { shell.visibleScreen?.phase == .failed }
        try await Task.sleep(for: .milliseconds(500))
        screenshot("error")
        shell.store["fixed"] = true
        shell.visibleScreen?.load()
        try await waitVisible("/broken")
        let content = try await text("#fixed")
        XCTAssertEqual(content, "ok")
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
        try await start { $0.nativeScreens["about"] = { _ in UIViewController() } }
        XCTAssertEqual(shell.status.screens.map(\.phase), [.ready, .idle])
        try shell.selectTab(id: "settings")
        try await waitVisible("/settings")
        screenshot("settings")
        try await tap("このアプリについて")
        try await wait("native screen") { shell.status.screens.last { $0.isVisible }?.phase == .native }
        shell.open(URL(string: "app:///")!)
        try await waitVisible("/")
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

    func testBridgeRejectsOtherOrigins() {
        let origin = WebOrigin.bundle
        XCTAssertTrue(origin.contains(URL(string: "mnwui://app/assets/a.js")!))
        XCTAssertFalse(origin.contains(URL(string: "https://app/")!))
        XCTAssertFalse(origin.contains(URL(string: "mnwui://evil/")!))
    }
}
