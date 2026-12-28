import XCTest

/// Goes through the apps of build-apps.sh, which know nothing of this test.
final class AppsUITests: XCTestCase {
    private var app: XCUIApplication!
    private var lastTap: (element: XCUIElement, label: String)?

    override func setUp() {
        continueAfterFailure = false
    }

    private func launch(_ id: String) {
        app = XCUIApplication(bundleIdentifier: id)
        app.launch()
    }

    private func see(_ text: String, line: UInt = #line) {
        wait(for: app.webViews.staticTexts[text], text, line: line)
    }

    private func tap(_ kind: XCUIElement.ElementType, _ label: String, line: UInt = #line) {
        let element = app.webViews.descendants(matching: kind)[label]
        wait(for: element, label, line: line)
        // The page can be read before the bars around it have their size, and moves once they do.
        var frame = CGRect.null
        for _ in 0..<40 where !(element.isHittable && element.frame == frame) {
            frame = element.frame
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        print("tapping \(label) at \(element.frame)")
        lastTap = (element, label)
        element.tap()
    }

    private func wait(for element: XCUIElement, _ label: String, line: UInt) {
        // The first launch of a simulator can take WebKit most of a minute.
        let found = element.waitForExistence(timeout: 90)
        if !found {
            print(app.debugDescription)
            // Tells a tap that got lost from a screen that does not open. The test has failed either way.
            if let lastTap, lastTap.element.exists {
                lastTap.element.tap()
                print("a second tap on \(lastTap.label) \(element.waitForExistence(timeout: 30) ? "worked" : "changed nothing")")
            }
        }
        XCTAssertTrue(found, "\(label) never appeared", line: line)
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

    func testOldReactRouterAndIndexHtml() {
        launch("com.example.rr5")
        see("home from config")
        // Its only tab needs no bar.
        XCTAssertFalse(app.tabBars.firstMatch.isHittable)
        tap(.button, "old")
        see("item 9")
        tap(.button, "back")
        see("home from config")
    }

    func testNextPages() {
        launch("com.example.nextshop")
        see("home from env")
        tap(.link, "item")
        see("item 8 x")
        back()
        see("home from env")
        tap(.link, "settings")
        see("settings page")
    }
}
