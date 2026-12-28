import XCTest

final class KeyboardTests: XCTestCase {
    /// WebKit leaves the field focused when a finger drags the keyboard away. The next tap opened the keyboard again,
    /// wherever it was, and now and then WebKit had the time to scroll to the field.
    func testATapElsewhereLeavesTheKeyboardClosed() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-open", "/focus"]
        app.launch()
        let field = app.webViews.textFields["memo"]
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 120))
        sleep(1)
        field.tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 60))
        XCTAssertTrue(app.staticTexts["フォーカス1回、ボタン0回"].waitForExistence(timeout: 30))
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        XCTAssertTrue(keyboard.waitForNonExistence(timeout: 30))
        sleep(1)
        app.buttons["押す"].tap()
        let pressed = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH 'ボタン1回'")).firstMatch
        XCTAssertTrue(pressed.waitForExistence(timeout: 30))
        sleep(1)
        XCTAssertEqual(pressed.label, "フォーカス1回、ボタン1回")
        field.tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 30), "the field does not open the keyboard again")
    }
}
