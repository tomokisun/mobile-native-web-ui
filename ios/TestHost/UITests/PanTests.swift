import XCTest

/// iOS 26 goes back from a swipe that starts anywhere on the page. Controls that move sideways come first.
final class PanTests: XCTestCase {
    private let app = XCUIApplication()
    private var bar: XCUIElement { app.navigationBars["横の操作"] }
    private var values: String { app.staticTexts.matching(NSPredicate(format: "label CONTAINS '移動'")).firstMatch.label }
    /// How often iOS began to go back since the launch.
    private var begun: String { app.staticTexts["gestures"].firstMatch.label }

    /// The page and iOS decide together what a finger does, which takes a busy simulator longer than the drag.
    private func hasBegun(_ expected: String) -> Bool {
        app.staticTexts.matching(NSPredicate(format: "identifier == 'gestures' AND label == %@", expected)).firstMatch.waitForExistence(timeout: 15)
    }

    private func waitUntilBegun(_ expected: String, line: UInt = #line) {
        XCTAssertTrue(hasBegun(expected), "\(begun) instead of \(expected)", line: line)
    }

    override func setUp() { continueAfterFailure = false }

    private func launch(_ path: String) {
        app.launchArguments = ["-gestures", "-open", path]
        app.launch()
        XCTAssertTrue(bar.waitForExistence(timeout: 120))
        XCTAssertTrue(app.sliders.firstMatch.waitForExistence(timeout: 30))
        sleep(2)
        XCTAssertEqual(begun, "edge 0, content 0")
    }

    private func drag(_ element: XCUIElement, from start: CGFloat, to end: CGFloat, y: CGFloat = 0.5) {
        element.coordinate(withNormalizedOffset: CGVector(dx: start, dy: y))
            .press(forDuration: 0.05, thenDragTo: element.coordinate(withNormalizedOffset: CGVector(dx: end, dy: y)))
        sleep(1)
    }

    func testControlsThatMoveSidewaysKeepTheScreen() {
        launch("/pan")
        let before = values
        drag(app.sliders.firstMatch, from: 0.12, to: 0.85)
        let slid = values
        XCTAssertNotEqual(slid, before)
        XCTAssertEqual(begun, "edge 0, content 0", "the slider")
        drag(app.buttons["つまみ"], from: 0.2, to: 0.9)
        let moved = values
        XCTAssertNotEqual(moved, slid)
        XCTAssertEqual(begun, "edge 0, content 0", "the handle")
        // The list's own text is scrolled out of view, so aim from the handle, which is 32 pt below the list.
        drag(app.buttons["つまみ"], from: 0.2, to: 0.8, y: -0.9)
        XCTAssertNotEqual(values, moved)
        XCTAssertEqual(begun, "edge 0, content 0", "the list")
        XCTAssertTrue(bar.isHittable)
    }

    func testTheRestOfThePageGoesBack() throws {
        guard #available(iOS 26, *) else { throw XCTSkip("only iOS 26 goes back from anywhere") }
        launch("/pan")
        drag(app.buttons["余白"], from: 0.2, to: 0.95)
        waitUntilBegun("edge 0, content 1")
    }

    /// Without the SDK the handle loses its touch, so the test above would notice.
    func testIOSGoesBackFromAHandleOnItsOwn() throws {
        guard #available(iOS 26, *) else { throw XCTSkip("only iOS 26 goes back from anywhere") }
        launch("/pan?raw=1")
        // The SDK hears nothing of these drags. A busy simulator now and then loses one.
        for _ in 0..<2 {
            drag(app.buttons["つまみ"], from: 0.2, to: 0.9)
            if hasBegun("edge 0, content 1") { return }
        }
        drag(app.buttons["つまみ"], from: 0.2, to: 0.9)
        waitUntilBegun("edge 0, content 1")
    }
}
