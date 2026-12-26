import XCTest

/// Goes through the apps of build-apps.sh, which know nothing of this test.
final class AppsUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
    }

    private func launch(_ id: String) {
        app = XCUIApplication(bundleIdentifier: id)
        app.launch()
    }

    private func see(_ text: String, line: UInt = #line) {
        // The first launch of a simulator can take WebKit most of a minute.
        let found = app.webViews.staticTexts[text].waitForExistence(timeout: 90)
        if !found { print(app.debugDescription) }
        XCTAssertTrue(found, "\(text) never appeared", line: line)
    }

    private func tap(_ kind: XCUIElement.ElementType, _ label: String, line: UInt = #line) {
        let element = app.webViews.descendants(matching: kind)[label]
        XCTAssertTrue(element.waitForExistence(timeout: 90), "\(label) never appeared", line: line)
        element.tap()
    }

    private func back() {
        app.navigationBars.buttons.firstMatch.tap()
    }

    func testNewApp() {
        launch("com.acme.starterkit")
        tap(.button, "マグカップ")
        see("2400円")
    }

    func testReactRouterAndSharedStore() {
        launch("com.example.shop")
        see("shop from env")
        see("cart 0")
        tap(.link, "item")
        see("loaded 3")
        tap(.button, "add 0")
        XCTAssertTrue(app.webViews.buttons["add 1"].waitForExistence(timeout: 30))
        tap(.button, "back")
        see("cart 1")
    }

    func testDataRouter() {
        launch("com.example.cra")
        see("home from env")
        tap(.link, "about")
        see("about page")
        back()
        see("home from env")
    }

    func testNextPages() {
        launch("com.example.nextshop")
        see("home from env")
        tap(.link, "item")
        see("item 8 x")
        back()
        see("home from env")
    }
}
