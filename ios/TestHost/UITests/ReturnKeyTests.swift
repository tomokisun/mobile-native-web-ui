import XCTest

/// Only a UI test presses the keys of the keyboard itself.
final class ReturnKeyTests: XCTestCase {
    func testTheReturnKeyGoesThroughTheFieldsAndClosesTheKeyboard() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-open", "/typing"]
        app.launch()
        let family = app.textFields["姓"]
        XCTAssertTrue(family.waitForExistence(timeout: 120))
        family.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 60))
        app.typeText("a\n")
        app.typeText("b\n")
        app.typeText("c")
        for (label, text) in [("姓", "a"), ("電話", "b"), ("メッセージ", "c")] {
            XCTAssertEqual((app.textFields[label].value as? String)?.lowercased(), text, label)
        }
        app.typeText("\n")
        XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 20), "the keyboard stays open")
    }
}
