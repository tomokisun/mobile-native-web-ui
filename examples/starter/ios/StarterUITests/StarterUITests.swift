import XCTest

final class StarterUITests: XCTestCase {
    func testOpensWebAndNativeScreens() {
        let app = XCUIApplication()
        app.launch()
        // The first launch of a simulator can take WebKit most of a minute.
        let row = app.webViews.buttons["マグカップ"]
        XCTAssertTrue(row.waitForExistence(timeout: 90))
        row.tap()

        let bar = app.navigationBars["マグカップ"]
        XCTAssertTrue(bar.waitForExistence(timeout: 30))
        XCTAssertTrue(app.webViews.staticTexts["2400円"].waitForExistence(timeout: 30))

        bar.buttons.firstMatch.tap()
        XCTAssertTrue(app.navigationBars["商品"].waitForExistence(timeout: 30))
        XCTAssertTrue(row.waitForExistence(timeout: 30))

        app.webViews.buttons["このアプリについて"].tap()
        XCTAssertTrue(app.staticTexts["バージョン 1.0.0"].waitForExistence(timeout: 30))
    }
}
