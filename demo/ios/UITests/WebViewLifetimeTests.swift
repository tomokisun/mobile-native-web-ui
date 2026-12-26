import XCTest

final class WebViewLifetimeTests: DemoTestCase {
    private func pushItems(_ count: Int) {
        openItem("トートバッグ 1")
        let names = ["マグカップ", "トートバッグ", "ノート", "デスクライト", "ブランケット"]
        for id in 2..<(count + 1) {
            tap("次の商品")
            expect(bar("\(names[id % 5]) \(id)"))
        }
    }

    func testWVW01_liveWebViewsStayBounded() throws {
        launch()
        pushItems(10)
        // Shown, one below, one spare, plus the visible screens of the other two tabs.
        eventually("live WebViews exceed the budget") { (try? self.shellState()).map { $0.live + $0.spares <= 5 } ?? false }
        let state = try shellState()
        XCTAssertEqual(state.depth, 11)
        XCTAssertGreaterThanOrEqual(state.hibernated, 9)
    }

    func testWVW02_spareIsReplenished() {
        launch()
        openItem("トートバッグ 1")
        eventually("spare was not replenished") { ((try? self.shellState())?.spares ?? 0) >= 1 }
    }

    func testWVW03_hibernatedScreenKeepsScrollAndInput() throws {
        launch()
        openItem("トートバッグ 1")
        let memo = element("メモ", in: .textField)
        focus(memo)
        app.typeText("keep")
        closeKeyboard()
        scrollDown()
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        let offset = element("次の商品").frame.minY
        tap("次の商品")
        expect(bar("ノート 2"))
        tap("次の商品")
        expect(bar("デスクライト 3"))
        eventually("first screen did not hibernate") { ((try? self.shellState())?.hibernated ?? 0) >= 1 }
        goBack()
        expect(bar("ノート 2"))
        goBack()
        expect(bar("トートバッグ 1"))
        let back = Date()
        expect(element("次の商品"))
        let restored = element("次の商品").frame.minY
        if abs(restored - offset) > 2 {
            let seconds = Date().timeIntervalSince(back)
            RunLoop.current.run(until: Date().addingTimeInterval(6))
            print("measured: WVW03 before \(offset), \(seconds) s after the return \(restored), 6 s later \(element("次の商品").frame.minY)")
        }
        XCTAssertEqual(restored, offset, accuracy: 2, "scroll position")
        XCTAssertEqual(memo.value as? String, "keep")
    }

    func testWVW04_memoryWarningHibernatesAllButVisible() {
        launch()
        openItem("トートバッグ 1")
        debug("memory-warning")
        eventually("covered screens stayed alive") { ((try? self.shellState())?.live ?? 9) == 1 }
        tap("カートに入れる")
        expect(element("カート 1点"))
        goBack()
        openItem("ノート 2")
    }

    func testWVW05_visibleProcessCrashRestoresScreen() {
        launch()
        openItem("トートバッグ 1")
        let memo = element("メモ", in: .textField)
        focus(memo)
        app.typeText("keep")
        // The page hands its state to the shell once typing pauses for a moment.
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        debug("kill-visible")
        eventually(timeout: 15, "screen did not come back with its input") { memo.exists && memo.value as? String == "keep" }
        expect(bar("トートバッグ 1"))
        tap("カートに入れる")
        expect(element("カート 1点"))
    }

    func testWVW06_hiddenProcessCrashIsNeverVisible() {
        launch()
        openItem("トートバッグ 1")
        debug("kill-hidden")
        goBack()
        openItem("ノート 2")
        expect(element("お気に入り"))
    }

    /// The CI script records this run and checks every frame (see tools/frames.py).
    func testWVW07_transitionsForRecording() {
        // A simulator on CI often needs more than 150 ms to render. Past the timeout the shell shows a spinner by design.
        launch(["-demoReadyTimeout", "5"])
        expect(element("トートバッグ 1"))
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        print("WVW07 begin \(Date().timeIntervalSince1970)")
        for name in ["トートバッグ 1", "ノート 2"] {
            openItem(name)
            goBack()
            expect(bar("商品"))
        }
        openItem("トートバッグ 1")
        swipeBack()
        eventually(timeout: 30, "no spare for the next tab") { ((try? self.shellState())?.spares ?? 0) >= 1 }
        openTab("アカウント")
        expect(bar("アカウント"))
        openTab("商品")
        expect(bar("商品"))
        print("WVW07 end \(Date().timeIntervalSince1970)")
    }
}
