import XCTest

/// WebKit counts the area of the home indicator in the viewport while a page is scrolled.
final class BottomBarTests: XCTestCase {
    func testAStickyBarStaysAboveTheHomeIndicator() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-open", "/sticky"]
        app.launch()
        let bar = app.buttons["送信"]
        XCTAssertTrue(bar.waitForExistence(timeout: 120))
        sleep(1)
        let limit = app.frame.maxY - 30
        XCTAssertLessThanOrEqual(bar.frame.maxY, limit, "at the top")
        for step in ["down", "down again"] {
            app.swipeUp()
            sleep(1)
            XCTAssertLessThanOrEqual(bar.frame.maxY, limit, step)
        }
        app.swipeDown(velocity: .slow)
        sleep(1)
        XCTAssertLessThanOrEqual(bar.frame.maxY, limit, "back up")
        XCTAssertGreaterThan(bar.frame.maxY, limit - 40, "too high")
    }
}
