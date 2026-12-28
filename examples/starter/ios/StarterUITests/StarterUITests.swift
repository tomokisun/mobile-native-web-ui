import XCTest

final class StarterUITests: XCTestCase {
    /// A simulator that starts for the first time is busy for minutes. WebKit can take most of one for a page then.
    private let patience: TimeInterval = 120

    func testOpensWebAndNativeScreens() {
        let app = XCUIApplication()
        app.launch()
        let row = app.webViews.buttons["マグカップ"]
        XCTAssertTrue(row.waitForExistence(timeout: patience))
        row.tap()

        let bar = app.navigationBars["マグカップ"]
        XCTAssertTrue(bar.waitForExistence(timeout: patience))
        XCTAssertTrue(app.webViews.staticTexts["2400円"].waitForExistence(timeout: patience))

        bar.buttons.firstMatch.tap()
        XCTAssertTrue(app.navigationBars["商品"].waitForExistence(timeout: patience))
        XCTAssertTrue(row.waitForExistence(timeout: patience))

        app.webViews.buttons["このアプリについて"].tap()
        XCTAssertTrue(app.staticTexts["バージョン 1.0.0"].waitForExistence(timeout: patience))
    }
}
