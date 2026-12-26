import XCTest

/// Walks both variants through the same steps. The host sets appearance and text size and records video.
final class CaptureTests: XCTestCase {
    private var app: XCUIApplication!
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"]!)
    private let label = ProcessInfo.processInfo.environment["LABEL"]!

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
    }

    func testStillsNative() throws { try stills("native") }
    func testStillsSDK() throws { try stills("sdk") }
    func testMotionNative() { motion("native") }
    func testMotionSDK() { motion("sdk") }

    private func launch(_ variant: String) {
        app = XCUIApplication()
        app.launchArguments = ["-variant", variant, "-AppleLanguages", "(ja)", "-AppleLocale", "ja_JP"]
        app.launch()
        XCTAssertTrue(element("マグカップ 1").waitForExistence(timeout: 60))
        pause(2)
    }

    private func element(_ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch
    }

    private func pause(_ seconds: TimeInterval) { RunLoop.current.run(until: Date().addingTimeInterval(seconds)) }

    private func point(_ element: XCUIElement) -> XCUICoordinate { element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)) }

    private func shoot(_ name: String) throws {
        pause(1.5)
        try XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent("\(label)-\(name).png"))
    }

    private func stills(_ variant: String) throws {
        launch(variant)
        try shoot("items-\(variant)")
        point(element("マグカップ 1")).tap()
        XCTAssertTrue(element("カートに入れる").waitForExistence(timeout: 10))
        try shoot("item-\(variant)")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        pause(1)
        let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        middle.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)), withVelocity: .slow, thenHoldForDuration: 0.5)
        try shoot("scrolled-\(variant)")
        app.tabBars.buttons["設定"].tap()
        XCTAssertTrue(element("バージョン").waitForExistence(timeout: 30))
        try shoot("settings-\(variant)")
    }

    /// Prints the time of every step, so frames of the recording can be found.
    private func motion(_ variant: String) {
        launch(variant)
        func step(_ name: String, _ action: () -> Void) {
            print("STEP \(variant) \(name) \(Date().timeIntervalSince1970)")
            action()
            pause(1.2)
        }
        step("press-row") { point(element("ノート 3")).press(forDuration: 1.2, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))) }
        step("relaunch") { launch(variant) }
        step("push") { point(element("マグカップ 1")).tap() }
        step("press-button") { point(element("カートに入れる")).press(forDuration: 1.2) }
        step("tap-tinted") { point(element("お気に入り")).tap() }
        step("swipe-back") {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)), withVelocity: .slow, thenHoldForDuration: 0)
        }
        step("tab") { app.tabBars.buttons["設定"].tap() }
        step("switch") { app.switches["メール"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap() }
        step("segment") { point(element("大")).tap() }
        step("scroll") { app.swipeUp() }
        print("STEP \(variant) end \(Date().timeIntervalSince1970)")
    }
}
