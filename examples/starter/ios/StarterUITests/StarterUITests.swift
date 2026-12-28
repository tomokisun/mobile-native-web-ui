import XCTest

// Temporary: tells whether a tap was lost or late.
final class StarterUITests: XCTestCase {
    func testOpensWebAndNativeScreens() {
        let app = XCUIApplication()
        app.launch()
        note("launched")
        let row = app.webViews.buttons["マグカップ"]
        XCTAssertTrue(row.waitForExistence(timeout: 120))
        note("row")
        row.tap()
        note("tapped")
        let bar = app.navigationBars["マグカップ"]
        let page = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'log:'")).firstMatch
        for _ in 0 ..< 60 where !bar.exists {
            note("no bar, " + (page.exists ? page.label : "no page"))
            Thread.sleep(forTimeInterval: 1)
        }
        note("bar \(bar.exists)")
        XCTAssertTrue(bar.exists)
    }

    private func note(_ text: String) { print("starter: \(Date().timeIntervalSince1970) test: \(text)") }
}
