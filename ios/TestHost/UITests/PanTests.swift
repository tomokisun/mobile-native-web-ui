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

    func testTheRestOfThePageGoesBack() throws {
        guard #available(iOS 26, *) else { throw XCTSkip("only iOS 26 goes back from anywhere") }
        drag(app.buttons["余白"], from: 0.2, to: 0.95, velocity: .fast)
        XCTAssertTrue(bar.waitForNonExistence(timeout: 5))
    }
}
