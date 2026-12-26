import XCTest

/// What impatient hands, bad networks and dying processes do to the shell.
final class StressTests: DemoTestCase {
    private var memo: XCUIElement { element("メモ", in: .textField) }

    func testSTR01_longSessionStaysBounded() throws {
        launch()
        for round in 1...15 {
            openItem("トートバッグ 1")
            tap("評価する")
            expect(bar("評価"))
            app.navigationBars["評価"].buttons["閉じる"].tap()
            expectGone(bar("評価"))
            openTab("ラボ")
            expect(bar("ラボ"))
            openTab("アカウント")
            expect(bar("アカウント"))
            openTab("商品")
            tap("カートに入れる")
            expect(element("カート \(round)点"))
            goBack()
            expect(bar("商品"))
        }
        eventually("live WebViews exceed the budget") { (try? self.shellState()).map { $0.live + $0.spares <= 5 } ?? false }
        XCTAssertEqual(try shellState().depth, 1)
    }

    func testSTR02_twoRowsAtOnceOpenOneScreen() throws {
        launch()
        expect(element("トートバッグ 1"))
        for _ in 1...5 {
            // XCUITest waits for the app to settle between taps, so the page presses its rows itself.
            debug("press-two-rows")
            expect(bar("トートバッグ 1"))
            RunLoop.current.run(until: Date().addingTimeInterval(1.5))
            XCTAssertEqual(try shellState().depth, 2)
            goBack()
            expect(bar("商品"))
        }
        openItem("ノート 2")
    }

    func testSTR03_hammeringBackKeepsStackAndScreenInStep() throws {
        launch()
        openItem("トートバッグ 1")
        for name in ["ノート 2", "デスクライト 3", "ブランケット 4"] {
            tap("次の商品")
            expect(bar(name))
        }
        app.navigationBars.buttons.element(boundBy: 0).tap(withNumberOfTaps: 3, numberOfTouches: 1)
        RunLoop.current.run(until: Date().addingTimeInterval(1.5))
        var state = try shellState()
        XCTAssertLessThan(state.depth, 5)
        let names = ["トートバッグ 1", "ノート 2", "デスクライト 3"]
        while state.depth > 1 {
            XCTAssertEqual(state.url, "/items/\(state.depth - 1)")
            expect(bar(names[state.depth - 2]))
            goBack()
            let before = state.depth
            eventually("back did nothing") { ((try? self.shellState())?.depth ?? before) < before }
            state = try shellState()
        }
        expect(bar("商品"))
        openItem("ノート 2")
    }

    func testSTR04_repeatedlyCancelledSwipesChangeNothing() throws {
        launch()
        openItem("トートバッグ 1")
        for _ in 1...10 { swipeBack(to: 0.25, hold: 0.2) }
        expect(bar("トートバッグ 1"))
        XCTAssertEqual(try shellState().depth, 2)
        tap("カートに入れる")
        expect(element("カート 1点"))
        swipeBack()
        expect(bar("商品"))
        openItem("ノート 2")
    }

    func testSTR05_leavingBeforeTheLoaderFinishes() throws {
        launch()
        openLab("遅い画面")
        expect(bar("レビュー"))
        goBack()
        expect(bar("ラボ"))
        RunLoop.current.run(until: Date().addingTimeInterval(11))
        XCTAssertEqual(try shellState().depth, 1)
        tap("ナビバー")
        eventually("the next screen did not open") { (try? self.shellState())?.url == "/lab/bar" }
    }

    func testSTR06_loaderFinishesBehindAnotherTab() {
        launch()
        openLab("遅い画面")
        expect(bar("レビュー"))
        openTab("アカウント")
        expect(bar("アカウント"))
        RunLoop.current.run(until: Date().addingTimeInterval(11))
        openTab("ラボ")
        expect(text(containing: "届いてすぐ使い始めました"))
    }

    func testSTR07_connectionCutMidResponse() throws {
        launch()
        let retry = app.buttons["再試行"]
        do {
            let server = try NewsServer(text: "途中で切れるお知らせ", isCut: true)
            defer { server.stop() }
            openLab("お知らせ")
            expect(retry)
        }
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        let server = try NewsServer(text: "新しいお知らせです")
        defer { server.stop() }
        retry.tap()
        expect(text(containing: "新しいお知らせです"))
        expectGone(retry)
    }

    func testSTR08_processDiesDuringPush() {
        launch()
        expect(element("トートバッグ 1"))
        for _ in 1...3 {
            debug("press-two-rows")
            debug("kill-visible")
            expect(bar("トートバッグ 1"), timeout: 20)
            expect(element("お気に入り"), timeout: 20)
            goBack()
            expect(element("ノート 2"), timeout: 20)
        }
    }

    func testSTR09_processDiesUnderModal() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expect(bar("評価"))
        let comment = element("コメント", in: .textView)
        focus(comment)
        app.typeText("draft")
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        debug("kill-visible")
        eventually(timeout: 20, "the modal did not come back with its input") { comment.exists && comment.value as? String == "draft" }
        app.navigationBars["評価"].buttons["閉じる"].tap()
        expect(app.alerts.buttons["破棄"], "the guard has to survive:")
        app.alerts.buttons["破棄"].tap()
        expectGone(bar("評価"))
        tap("カートに入れる")
        expect(element("カート 1点"))
    }

    func testSTR10_repeatedTripsToTheBackground() {
        launch()
        openItem("トートバッグ 1")
        focus(memo)
        app.typeText("keep")
        for _ in 1...8 {
            XCUIDevice.shared.press(.home)
            XCTAssertTrue(app.wait(for: .runningBackground, timeout: 10))
            app.activate()
            expect(bar("トートバッグ 1"))
        }
        XCTAssertEqual(memo.value as? String, "keep")
        tap("カートに入れる")
        expect(element("カート 1点"))
    }

    func testSTR11_rotationKeepsScreenAndInput() throws {
        launch()
        openItem("トートバッグ 1")
        focus(memo)
        app.typeText("keep")
        closeKeyboard()
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        eventually("did not rotate") { self.app.frame.width > self.app.frame.height }
        eventually("the page kept its old width") { self.memo.exists && self.memo.frame.width > self.app.frame.width * 0.6 }
        XCTAssertEqual(memo.value as? String, "keep")
        XCUIDevice.shared.orientation = .portrait
        eventually("did not rotate back") { self.app.frame.width < self.app.frame.height }
        eventually("the page kept its landscape width") { self.memo.exists && self.memo.frame.maxX <= self.app.frame.width }
        XCTAssertEqual(memo.value as? String, "keep")
        XCTAssertEqual(try shellState().depth, 2)
        tap("カートに入れる")
        expect(element("カート 1点"))
    }

    func testSTR12_goingBackWithTheKeyboardOpen() {
        launch()
        expect(element("トートバッグ 1"))
        let top = element("トートバッグ 1").frame.minY
        openItem("トートバッグ 1")
        focus(memo)
        expect(app.keyboards.firstMatch)
        goBack()
        expect(bar("商品"))
        expectGone(app.keyboards.firstMatch)
        XCTAssertEqual(element("トートバッグ 1").frame.minY, top, accuracy: 2)
        openTab("ラボ")
        expect(bar("ラボ"))
    }
}
