import XCTest

final class KeyboardTests: DemoTestCase {
    private func openForm() -> XCUIElement {
        launch()
        openLab("入力フォーム")
        let field = element("下端の入力欄", in: .textField)
        expect(field)
        for _ in 0..<5 where !field.isHittable { app.swipeUp() }
        return field
    }

    func testKEY01_focusedFieldStaysAboveKeyboard() {
        let field = openForm()
        field.tap()
        let keyboard = app.keyboards.firstMatch
        expect(keyboard)
        eventually("field is behind the keyboard") { field.frame.maxY <= keyboard.frame.minY + 1 }
        app.typeText("abc")
        expect(element("入力値 abc"))
    }

    func testKEY02_layoutReturnsAfterKeyboardCloses() {
        launch()
        openLab("入力フォーム")
        let first = element("氏名", in: .textField)
        expect(first)
        let before = first.frame
        first.tap()
        expect(app.keyboards.firstMatch)
        // Dragging the page into the keyboard closes it, as in native apps.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        expectGone(app.keyboards.firstMatch)
        eventually("layout did not return") { abs(first.frame.minY - before.minY) < 1 }
    }

    func testKEY03_noAccessoryBar() {
        openForm().tap()
        expect(app.keyboards.firstMatch)
        XCTAssertFalse(app.toolbars.firstMatch.exists, "the form accessory bar is visible")
    }

    func testKEY04_japaneseInputMatchesValue() {
        let field = openForm()
        field.tap()
        app.typeText("日本語の入力")
        expect(element("入力値 日本語の入力"))
        XCTAssertEqual(field.value as? String, "日本語の入力")
    }
}
