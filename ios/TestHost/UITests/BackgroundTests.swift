import XCTest

/// What is left of the app when iOS ends it in the background.
final class BackgroundTests: XCTestCase {
    /// iOS asks for the screens about a second after the app has left. This page tells its input later than that.
    func testInputOfABusyPageIsKept() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-open", "/busy", "-restores"]
        app.launch()
        let field = app.webViews.textFields["memo"]
        XCTAssertTrue(field.waitForExistence(timeout: 120))
        sleep(1)
        field.tap()
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 30)
        app.typeText("x")
        leave(app)
        app.launchArguments = ["-restores"]
        app.launch()
        XCTAssertTrue(app.navigationBars["忙しい画面"].waitForExistence(timeout: 120), "the screen was lost")
        let isKept = expectation(for: NSPredicate(format: "exists == true AND value == 'x'"), evaluatedWith: field)
        XCTAssertEqual(XCTWaiter.wait(for: [isKept], timeout: 60), .completed, "the input was lost: \(field.value ?? "")")
        // When an app that just came back is ended in front, the simulator stops keeping its scenes.
        leave(app)
    }

    private func leave(_ app: XCUIApplication) {
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 60))
        sleep(12)
        app.terminate()
    }
}
