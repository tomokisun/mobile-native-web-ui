import XCTest

final class KitTests: DemoTestCase {
    func testKIT03_inputsWork() {
        launch()
        openLab("入力の部品")
        expect(element("注文 牛乳なし M 1杯"))
        tap("牛乳を入れる")
        tap("Sサイズ")
        tap("増やす")
        tap("増やす")
        tap("減らす")
        expect(element("注文 牛乳入り S 2杯"))
        tap("セール")
        expect(element("セールを表示中"))
        let mail = element("メール", in: .textField)
        focus(mail)
        app.typeText("abc")
        expect(text(containing: "メールアドレスの形で"))
        app.typeText("@example.com")
        expectGone(text(containing: "メールアドレスの形で"))
    }

    func testKIT04_sliderDoesNotGoBack() throws {
        launch()
        openLab("入力の部品")
        let slider = element("音量", in: .slider)
        expect(slider)
        drag(slider, from: 0.4, by: CGVector(dx: slider.frame.width * 0.4, dy: 0))
        eventually("the value was not committed") { (70...90).contains(self.committedVolume) }
        expect(bar("入力の部品"))
        XCTAssertEqual(try shellState().depth, 2)
    }

    private var committedVolume: Int {
        text(containing: "決定した音量").label.split(separator: " ").last.flatMap { Int($0) } ?? -1
    }

    func testKIT05_swipeShowsAndRunsActions() throws {
        launch()
        openLab("行の操作")
        let mail = element("メール2")
        expect(mail)
        XCTAssertNil(try shownAction())
        drag(row("メール2"), from: 0.8, by: CGVector(dx: -110, dy: 0))
        var action = CGRect.null
        eventually("the action does not come to rest") {
            Thread.sleep(forTimeInterval: 0.3)
            guard let now = try? self.shownAction() else { return false }
            defer { action = now }
            return now == action
        }
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: action.midX, dy: action.midY)).tap()
        expect(element("メール2を削除"))
        expectGone(mail)

        // The finger rests before it moves. WebKit then clicks where it came down, and the next row must not open.
        drag(row("メール3"), from: 0.9, by: CGVector(dx: -app.frame.width * 0.8, dy: 0), after: 0.4)
        expect(element("メール3を削除"))
        awaitStill(element("メール4"))
        tap("メール4")
        expect(element("メール4を開く"))
    }

    func testKIT06_verticalDragOnARowScrolls() throws {
        launch()
        openLab("行の操作")
        let mail = element("メール8")
        expect(mail)
        let before = mail.frame.minY
        drag(row("メール8"), from: 0.8, by: CGVector(dx: -25, dy: -200))
        eventually("the page did not scroll") { mail.frame.minY < before - 100 }
        XCTAssertNil(try shownAction())
        expect(bar("行の操作"))
    }

    func testKIT07_rowsMoveByTheirHandle() {
        launch()
        openLab("行の操作")
        tap("順番")
        let handle = element("並べ替え: メール2")
        expect(handle)
        let distance = element("並べ替え: メール4").frame.midY - handle.frame.midY
        drag(handle, from: 0.5, by: CGVector(dx: 0, dy: distance))
        expect(element("メール2を4番目へ"))
        eventually("the rows kept their order") { self.element("並べ替え: メール2").frame.minY > self.element("並べ替え: メール4").frame.minY }
    }

    func testKIT08_rowActionsAreInTheTree() {
        launch()
        openLab("行の操作")
        expect(element("メール1"))
        XCTAssertGreaterThanOrEqual(app.webViews.buttons.matching(NSPredicate(format: "label == '削除'")).count, 10)
        tap("順番")
        expect(element("並べ替え: メール1", in: .button))
    }

    /// Rows below a removed one slide up for a moment.
    private func awaitStill(_ element: XCUIElement) {
        var last = element.frame
        eventually("\(element) keeps moving") {
            Thread.sleep(forTimeInterval: 0.3)
            let now = element.frame
            defer { last = now }
            return now == last
        }
    }

    private func row(_ name: String) -> XCUIElement { element(name) }

    /// Drags from a place on the line of `element` and holds still at the end, so that speed adds nothing.
    /// `fraction` counts along the element, or along the screen for the short label of a row.
    private func drag(_ element: XCUIElement, from fraction: CGFloat, by offset: CGVector, after rest: TimeInterval = 0.05) {
        let line = element.elementType == .slider || element.elementType == .button && element.label.hasPrefix("並べ替え")
            ? element.frame
            : CGRect(x: 0, y: element.frame.minY, width: app.frame.width, height: element.frame.height)
        let start = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: line.minX + line.width * fraction, dy: line.midY))
        start.press(forDuration: rest, thenDragTo: start.withOffset(offset), withVelocity: .slow, thenHoldForDuration: 0.2)
    }

    /// Where the action of an open row is. The actions of the other rows wait beyond the right edge.
    private func shownAction() throws -> CGRect? {
        let edge = app.frame.maxX
        func find(_ node: XCUIElementSnapshot) -> CGRect? {
            if node.elementType == .button, node.label == "削除", node.frame.midX < edge { return node.frame }
            // Not `lazy.compactMap(find).first`: that searches each branch with a match twice, on every level.
            for child in node.children {
                if let frame = find(child) { return frame }
            }
            return nil
        }
        return try find(app.webViews.firstMatch.snapshot())
    }
}
