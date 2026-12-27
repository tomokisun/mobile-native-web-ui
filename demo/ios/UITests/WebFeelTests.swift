import XCTest

final class WebFeelTests: DemoTestCase {
    /// Edit menus and callouts are native, so any of them means the page felt like a web page.
    private var selectionMenu: XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label IN {'コピー', 'Copy', '調べる', 'Look Up'}")).firstMatch
    }

    func testWEB01_longPressOnControlsDoesNotSelect() {
        launch()
        openLab("文字とジェスチャー")
        for label in ["選択できない見出し", "押した回数 0", "選択できない段落です。"] {
            let target = element(label)
            expect(target)
            target.press(forDuration: 1.2)
            XCTAssertFalse(selectionMenu.waitForExistence(timeout: 1), "menu after long press on \(label)")
        }
    }

    func testWEB02_selectableTextCanBeSelected() {
        launch()
        openLab("文字とジェスチャー")
        let body = text(containing: "選択できる本文です")
        expect(body)
        // The menu comes when the finger leaves text that is selected by then, which takes a slow machine over a second.
        for _ in 0..<3 {
            body.press(forDuration: 3)
            if selectionMenu.waitForExistence(timeout: 5) { return }
            // Drops the selection, because a long press inside one brings up no menu.
            element("選択できない見出し").tap()
        }
        XCTFail("no menu after long presses on selectable text")
    }

    func testWEB03_doubleTapAndPinchDoNotZoom() {
        launch()
        openLab("文字とジェスチャー")
        let heading = element("選択できない見出し")
        expect(heading)
        let before = heading.frame
        heading.doubleTap()
        app.webViews.firstMatch.pinch(withScale: 2, velocity: 2)
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        XCTAssertEqual(heading.frame, before)
    }

    func testWEB04_focusDoesNotZoom() {
        launch()
        openLab("入力フォーム")
        let field = element("氏名", in: .textField)
        expect(field)
        let width = field.frame.width
        field.tap()
        expect(app.keyboards.firstMatch)
        XCTAssertEqual(field.frame.width, width, accuracy: 1)
    }

    func testWEB05_longPressOnLinkShowsNothing() {
        launch()
        openLab("文字とジェスチャー")
        let link = element("商品1へのリンク")
        expect(link)
        link.press(forDuration: 1.5)
        XCTAssertFalse(selectionMenu.waitForExistence(timeout: 1))
        XCTAssertFalse(app.collectionViews.buttons.firstMatch.exists, "context menu opened")
    }

    func testWEB06_rowShowsPressedState() throws {
        launch()
        openTab("ラボ")
        let row = element("ナビバー")
        expect(row)
        let screen = app.frame
        // Right half of the row, away from the text.
        let area = CGRect(x: 0.6, y: (row.frame.minY + 6) / screen.height, width: 0.2, height: (row.frame.height - 12) / screen.height)
        let before = try Pixels(XCUIScreen.main.screenshot()).meanLuminance(in: area)
        var pressed: XCUIScreenshot?
        let captured = expectation(description: "screenshot")
        DispatchQueue.global().asyncAfter(deadline: .now() + 1.5) {
            pressed = XCUIScreen.main.screenshot()
            captured.fulfill()
        }
        row.press(forDuration: 3)
        wait(for: [captured], timeout: 10)
        let during = try Pixels(XCTUnwrap(pressed)).meanLuminance(in: area)
        XCTAssertGreaterThan(abs(before - during), 0.02, "no pressed state")
        XCTAssertLessThan(abs(before - during), 0.3, "looks like the default tap highlight")
    }

    func testWEB06_pressedRowIsTheOneUnderTheFinger() {
        // Both measurements matter, also when the first one is off.
        continueAfterFailure = true
        launch()
        openLab("タッチの位置")
        expect(bar("タッチの位置"))
        press(row: 3)
        scrollDown()
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        let middle = app.frame.midY
        press(row: (4...40).first { element("行\($0)").frame.minY > middle } ?? 40)
    }

    private func press(row number: Int) {
        let row = element("行\(number)")
        expect(row)
        row.press(forDuration: 0.6)
        let measured = text(containing: "対象=")
        eventually("nothing was measured") { measured.exists }
        RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        print("measured: WEB06 行\(number) \(row.frame): \(measured.label)")
        XCTAssertTrue(measured.label.hasPrefix("対象=行\(number) 座標=行\(number) 押下=行\(number) "), "row \(number) at \(row.frame): \(measured.label)")
    }

    func testWEB07_followsDarkMode() throws {
        get("http://127.0.0.1:8790/appearance/light")
        defer { get("http://127.0.0.1:8790/appearance/light") }
        launch()
        expect(element("トートバッグ 1"))
        let content = CGRect(x: 0.6, y: 0.4, width: 0.1, height: 0.3)
        XCTAssertGreaterThan(try Pixels(XCUIScreen.main.screenshot()).meanLuminance(in: content), 0.8)
        get("http://127.0.0.1:8790/appearance/dark")
        var luminance = 1.0
        for _ in 0..<30 where luminance >= 0.2 {
            RunLoop.current.run(until: Date().addingTimeInterval(0.3))
            luminance = try Pixels(XCUIScreen.main.screenshot()).meanLuminance(in: content)
        }
        let nativeIsDark = try shellState().dark
        XCTAssertLessThan(luminance, 0.2, "page stayed light, native side is dark: \(nativeIsDark)")
        openItem("トートバッグ 1")
        XCTAssertLessThan(try Pixels(XCUIScreen.main.screenshot()).meanLuminance(in: CGRect(x: 0.9, y: 0.4, width: 0.08, height: 0.3)), 0.3)
    }

    func testWEB08_largestTextGrowsWithoutOverflow() {
        launch()
        openLab("文字とジェスチャー")
        let normal = element("選択できない段落です。")
        expect(normal)
        let height = normal.frame.height
        app.terminate()

        launch(["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        openLab("文字とジェスチャー")
        let large = element("選択できない段落です。")
        expect(large)
        XCTAssertGreaterThan(large.frame.height, height * 1.5)
        for item in app.webViews.staticTexts.allElementsBoundByIndex where item.exists {
            XCTAssertLessThanOrEqual(item.frame.maxX, app.frame.width + 1, "overflows: \(item.label)")
        }
    }

    func testWEB09_pageDoesNotMoveSideways() {
        launch()
        openLab("文字とジェスチャー")
        let heading = element("選択できない見出し")
        expect(heading)
        let x = heading.frame.minX
        app.webViews.firstMatch.swipeLeft()
        XCTAssertEqual(heading.frame.minX, x, accuracy: 0.5)
    }
}
