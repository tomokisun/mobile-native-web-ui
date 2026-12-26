import XCTest

final class NavigationTests: DemoTestCase {
    func testNAV01_pushShowsRenderedScreen() {
        launch()
        tap("トートバッグ 1")
        // Runs first on a simulator that has just booted, where starting a page takes much longer.
        expect(bar("トートバッグ 1"), timeout: 60)
        expect(element("お気に入り"))
    }

    func testNAV02_slowLoaderPushesSkeletonFirst() {
        launch()
        openLab("遅い画面")
        expect(bar("レビュー"), timeout: 1.5, "pushed before the 10 s loader finished:")
        XCTAssertFalse(text(containing: "届いてすぐ使い始めました").exists)
        expect(text(containing: "届いてすぐ使い始めました"), timeout: 30)
    }

    func testNAV03_backButtonReturnsToUsableScreen() {
        launch()
        openItem("トートバッグ 1")
        goBack()
        expect(bar("商品"))
        openItem("ノート 2")
    }

    func testNAV04_edgeSwipePops() {
        launch()
        openItem("トートバッグ 1")
        swipeBack()
        expect(bar("商品"))
        openItem("ノート 2")
    }

    func testNAV05_cancelledSwipeKeepsScreenUsable() throws {
        launch()
        openItem("トートバッグ 1")
        swipeBack(to: 0.25, hold: 0.5)
        expect(bar("トートバッグ 1"))
        XCTAssertEqual(try shellState().depth, 2)
        tap("カートに入れる")
        expect(element("カート 1点"))
    }

    func testNAV06_previousScreenIsLiveDuringSwipe() throws {
        launch()
        openItem("トートバッグ 1")
        // The gesture call blocks, so the screen is captured from another thread while the finger is held.
        var midway: XCUIScreenshot?
        let captured = expectation(description: "screenshot")
        DispatchQueue.global().asyncAfter(deadline: .now() + 2) {
            midway = XCUIScreen.main.screenshot()
            captured.fulfill()
        }
        swipeBack(to: 0.45, hold: 3)
        wait(for: [captured], timeout: 10)
        let shot = try XCTUnwrap(midway)
        add(XCTAttachment(screenshot: shot))
        // The uncovered left part shows list rows, so it contains many dark text pixels.
        let left = try Pixels(shot).inkRatio(in: CGRect(x: 0.02, y: 0.25, width: 0.3, height: 0.5))
        XCTAssertGreaterThan(left, 0.01, "previous screen looks blank during the swipe")
    }

    func testNAV07_replaceSwapsCurrentScreen() throws {
        launch()
        openItem("トートバッグ 1")
        tap("次の商品に差し替え")
        expect(bar("ノート 2"))
        XCTAssertEqual(try shellState().depth, 2)
        goBack()
        expect(bar("商品"))
    }

    func testNAV08_popToRoot() throws {
        launch()
        openItem("トートバッグ 1")
        tap("次の商品")
        expect(bar("ノート 2"))
        tap("次の商品")
        expect(bar("デスクライト 3"))
        tap("商品一覧へ戻る")
        expect(bar("商品"))
        XCTAssertEqual(try shellState().depth, 1)
    }

    func testNAV09_modalOpensAndCloses() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expect(bar("評価"))
        app.navigationBars["評価"].buttons["閉じる"].tap()
        expectGone(bar("評価"))
        tap("カートに入れる")
        expect(element("カート 1点"))
    }

    func testNAV10_sheetDismissesByDraggingDown() {
        launch()
        app.navigationBars["商品"].buttons["絞り込み"].tap()
        let sheet = bar("絞り込み")
        expect(sheet)
        sheet.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        expectGone(sheet)
        openItem("トートバッグ 1")
    }

    func testNAV11_resultReturnsToOpener() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expect(bar("評価"))
        tap("5点")
        focus(element("コメント", in: .textView))
        app.typeText("good")
        app.navigationBars["評価"].buttons["送信"].tap()
        expectGone(bar("評価"))
        expect(element("評価する 5点"))
    }

    func testNAV12_guardAsksBeforeLeaving() {
        launch()
        openItem("トートバッグ 1")
        tap("評価する")
        expect(bar("評価"))
        let comment = element("コメント", in: .textView)
        focus(comment)
        app.typeText("draft")

        app.navigationBars["評価"].buttons["閉じる"].tap()
        expect(app.alerts.buttons["編集を続ける"])
        app.alerts.buttons["編集を続ける"].tap()
        XCTAssertEqual(comment.value as? String, "draft")

        bar("評価").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        expect(app.alerts.buttons["破棄"], "swipe down must ask too:")
        app.alerts.buttons["破棄"].tap()
        expectGone(bar("評価"))
    }

    func testNAV13_tabsKeepTheirOwnStacks() throws {
        launch()
        openItem("トートバッグ 1")
        openTab("ラボ")
        expect(bar("ラボ"))
        XCTAssertEqual(try shellState().depth, 1)
        openTab("商品")
        expect(bar("トートバッグ 1"))
        XCTAssertEqual(try shellState().depth, 2)
        tap("カートに入れる")
    }

    func testNAV14_urlOfAnotherTabSwitchesTab() {
        launch()
        openLab("アカウントへ")
        expect(bar("アカウント"))
        XCTAssertTrue(app.tabBars.buttons["アカウント"].isSelected)
    }

    func testNAV15_externalLinkOpensInAppBrowser() throws {
        launch()
        openItem("トートバッグ 1")
        tap("メーカーのサイト")
        let done = app.buttons.matching(NSPredicate(format: "label IN {'完了', 'Done', '閉じる', 'Close'}")).firstMatch
        expect(done, timeout: 20)
        XCTAssertEqual(app.state, .runningForeground)
        // Safari drops taps while it is still sliding in.
        for _ in 0..<3 where done.exists {
            done.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            _ = done.waitForNonExistence(timeout: 4)
        }
        expect(bar("トートバッグ 1"))
        XCTAssertEqual(try shellState().url, "/items/1")
    }

    func testNAV16_doubleTapPushesOnce() throws {
        launch()
        let row = element("トートバッグ 1")
        expect(row)
        debug("watch-touches")
        row.doubleTap()
        if !bar("トートバッグ 1").waitForExistence(timeout: 10) {
            XCTFail("nothing was pushed, the page saw: \(String(decoding: debug("touches") ?? Data(), as: UTF8.self))")
        }
        RunLoop.current.run(until: Date().addingTimeInterval(1.5))
        XCTAssertEqual(try shellState().depth, 2)
    }

    func testNAV17_routeCanBeNative() throws {
        launch()
        openLab("ネイティブ画面")
        expect(app.staticTexts["ネイティブで描いた画面"])
        XCTAssertEqual(try shellState().url, "/lab/native-screen")
        goBack()
        expect(bar("ラボ"))
    }

    func testNAV18_unknownRouteShowsErrorAndGoesBack() {
        launch()
        openLab("存在しない画面")
        expect(app.staticTexts["表示できません"])
        goBack()
        tap("ナビバー")
        expect(bar("ナビバー"))
    }

    func testNAV19_deepLinkOpensScreenColdAndWarm() {
        app = XCUIApplication()
        app.launchArguments = arguments(reset: true)
        app.open(URL(string: "mnwuidemo://items/7")!)
        expect(bar("ノート 7"), timeout: 20, "cold start:")
        app.open(URL(string: "mnwuidemo://items/8")!)
        expect(bar("デスクライト 8"), "while running:")
    }
}
