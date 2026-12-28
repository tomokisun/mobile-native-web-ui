import XCTest

/// A page with a text field at its bottom, as in a chat.
final class ComposerTests: XCTestCase {
    private let app = XCUIApplication()
    private var field: XCUIElement { app.textFields["メッセージ"] }
    private var keyboard: XCUIElement { app.keyboards.firstMatch }

    override func setUp() {
        continueAfterFailure = false
        app.launchArguments = ["-open", "/composer"]
        app.launch()
        XCTAssertTrue(field.waitForExistence(timeout: 120))
        sleep(1)
    }

    /// The distance from a line of the page to the field.
    private func distance(_ line: XCUIElement) -> CGFloat { field.frame.minY - line.frame.maxY }

    /// A line that stays in view when the page moves up with the field.
    private func lineInView() -> XCUIElement {
        let number = (1...60).first { let line = app.staticTexts["\($0)行目"]; return line.exists && line.frame.minY > app.frame.height * 0.6 }
        return app.staticTexts["\(number ?? 1)行目"]
    }

    private func openKeyboard() {
        field.tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 60))
        waitUntilKeyboardRests()
        sleep(1)
    }

    /// On a busy simulator XCUITest can report a place in the upper half of the screen for a keyboard that has just opened.
    private func waitUntilKeyboardRests() {
        var last = CGRect.null
        for _ in 0..<40 {
            let frame = keyboard.frame
            if frame == last, frame.minY > app.frame.midY { return }
            last = frame
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTFail("the keyboard does not come to rest: \(last)")
    }

    private func assertAboveKeyboard(_ when: String) {
        let (typed, keys) = (field.frame, keyboard.frame)
        XCTAssertLessThanOrEqual(typed.maxY, keys.minY + 1, "behind the keyboard \(when), which is at \(keys)")
        // The suggestions above the keys are not part of the element.
        XCTAssertGreaterThan(typed.maxY, keys.minY - 90, "too high \(when), the keyboard is at \(keys)")
    }

    private func assertAtBottom(_ when: String) {
        XCTAssertLessThanOrEqual(field.frame.maxY, app.frame.maxY - 30, "over the home indicator \(when)")
        XCTAssertGreaterThan(field.frame.maxY, app.frame.maxY - 90, "too high \(when)")
    }

    func testTheFieldStaysAboveTheKeyboard() {
        app.swipeUp()
        sleep(1)
        assertAtBottom("before")
        let line = lineInView()
        let before = distance(line)
        openKeyboard()
        assertAboveKeyboard("at first")
        XCTAssertEqual(distance(line), before, accuracy: 3, "the page does not move with the field")
        app.typeText("\n")
        XCTAssertTrue(keyboard.waitForNonExistence(timeout: 20))
        sleep(1)
        assertAtBottom("after the return key")
        XCTAssertEqual(distance(line), before, accuracy: 3, "the page does not move back")

        openKeyboard()
        let page = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
        for (step, by) in [("scrolled down", -150.0), ("scrolled up", 120.0)] {
            page.press(forDuration: 0.05, thenDragTo: page.withOffset(CGVector(dx: 0, dy: by)), withVelocity: .slow, thenHoldForDuration: 0.2)
            sleep(1)
            assertAboveKeyboard(step)
        }
    }

    func testAFingerDragsTheKeyboardAway() {
        app.swipeUp()
        openKeyboard()
        let page = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
        page.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)), withVelocity: .slow, thenHoldForDuration: 0.1)
        XCTAssertTrue(keyboard.waitForNonExistence(timeout: 20))
        sleep(1)
        assertAtBottom("after a drag")
        let line = lineInView()
        let before = distance(line)
        openKeyboard()
        assertAboveKeyboard("again")
        XCTAssertEqual(distance(line), before, accuracy: 3, "the page does not move with the field again")
    }
}
