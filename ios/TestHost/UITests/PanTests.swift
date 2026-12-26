import XCTest

/// iOS 26 takes swipes on the page for its own way back. Controls that move sideways come first.
final class PanTests: XCTestCase {
    private let app = XCUIApplication()
    private var bar: XCUIElement { app.navigationBars["横の操作"] }
    private var values: String { app.staticTexts.matching(NSPredicate(format: "label CONTAINS '移動'")).firstMatch.label }

    override func setUp() {
        continueAfterFailure = false
        launch("/pan")
    }

    private func launch(_ path: String) {
        app.launchArguments = ["-open", path]
        app.launch()
        XCTAssertTrue(bar.waitForExistence(timeout: 120))
        XCTAssertTrue(app.sliders.firstMatch.waitForExistence(timeout: 30))
        sleep(1)
    }

    private func drag(_ element: XCUIElement, from start: CGFloat, to end: CGFloat, y: CGFloat = 0.5, velocity: XCUIGestureVelocity = .default) {
        element.coordinate(withNormalizedOffset: CGVector(dx: start, dy: y))
            .press(forDuration: 0.05, thenDragTo: element.coordinate(withNormalizedOffset: CGVector(dx: end, dy: y)), withVelocity: velocity, thenHoldForDuration: 0)
        sleep(1)
    }

    func testControlsThatMoveSidewaysKeepTheScreen() {
        let before = values
        drag(app.sliders.firstMatch, from: 0.12, to: 0.85)
        XCTAssertTrue(bar.isHittable, "the slider closed the screen")
        let slid = values
        XCTAssertNotEqual(slid, before)
        drag(app.buttons["つまみ"], from: 0.2, to: 0.9)
        XCTAssertTrue(bar.isHittable, "the handle closed the screen")
        XCTAssertNotEqual(values, slid)
        let left = values
        // The list's own text is scrolled out of view, so aim from the handle, which is 32 pt below the list.
        drag(app.buttons["つまみ"], from: 0.2, to: 0.8, y: -0.9)
        XCTAssertTrue(bar.isHittable, "the list closed the screen")
        XCTAssertNotEqual(values, left)
    }

    /// Drags to the right in the middle of the window. The log says which recognizers fired.
    private func swipeBack(_ path: String, title: String, from start: CGFloat = 0.3, y: CGFloat = 0.75) -> Bool {
        app.launchArguments = ["-gestures", "-open", path]
        app.launch()
        let bar = app.navigationBars[title]
        XCTAssertTrue(bar.waitForExistence(timeout: 120))
        sleep(2)
        app.coordinate(withNormalizedOffset: CGVector(dx: start, dy: y))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: y)), withVelocity: .fast, thenHoldForDuration: 0)
        sleep(2)
        let isBack = !bar.exists
        print("warning: MNWUI swipe \(path) from \(start): \(isBack ? "went back" : "stayed"); \(app.staticTexts["gestures"].firstMatch.label)")
        return isBack
    }

    func testSwipesGoBack() throws {
        guard #available(iOS 26, *) else { throw XCTSkip("only iOS 26 goes back from anywhere") }
        continueAfterFailure = true
        XCTAssertTrue(swipeBack("/about", title: "このアプリについて"), "native screen, middle")
        XCTAssertTrue(swipeBack("/pan", title: "横の操作", from: 0.001), "page, left edge")
        XCTAssertTrue(swipeBack("/pan", title: "横の操作"), "page, middle")
        _ = swipeBack("/pan?raw=1", title: "横の操作")
        _ = swipeBack("/sticky", title: "長いページ")
    }
}
