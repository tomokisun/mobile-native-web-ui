import UIKit
import XCTest

/// Launches the demo app and finds elements by what a user (or VoiceOver) perceives, never by DOM details.
class DemoTestCase: XCTestCase {
    var app: XCUIApplication!

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
    }

    override func tearDown() {
        // CI logs are the only record some readers can open, so failures carry the screen as text.
        if let run = testRun, run.totalFailureCount > 0, app?.state == .runningForeground {
            print("=== screen at failure of \(name)\n\(app.debugDescription.prefix(9000))")
            let picture = XCUIScreen.main.screenshot().image
            let size = CGSize(width: 240, height: 240 * picture.size.height / picture.size.width)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let small = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.5) { _ in
                picture.draw(in: CGRect(origin: .zero, size: size))
            }
            print("data:image/jpeg;base64,\(small.base64EncodedString())\n=== end of screen")
        }
        app?.terminate()
        super.tearDown()
    }

    @discardableResult
    func launch(_ arguments: [String] = [], reset: Bool = true) -> XCUIApplication {
        app = XCUIApplication()
        app.launchArguments = self.arguments(reset: reset) + arguments
        app.launch()
        return app
    }

    func arguments(reset: Bool) -> [String] {
        ["-AppleLanguages", "(ja)", "-AppleLocale", "ja_JP", "-demoDebugServer", "YES"] + (reset ? ["-demoReset", "YES"] : [])
    }

    // MARK: Finding

    /// Matches a label exactly, or a row whose label continues with its detail text.
    private func matching(_ label: String) -> NSPredicate {
        NSPredicate(format: "label == %@ OR label BEGINSWITH %@", label, label + " ")
    }

    func element(_ label: String, in type: XCUIElement.ElementType = .any) -> XCUIElement {
        app.webViews.descendants(matching: type).matching(matching(label)).firstMatch
    }

    func text(containing part: String) -> XCUIElement {
        app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    func bar(_ title: String) -> XCUIElement { app.navigationBars[title] }

    // MARK: Asserting

    func expect(_ element: XCUIElement, timeout: TimeInterval = 10, _ message: String = "", file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: timeout), "\(message) not found: \(element)", file: file, line: line)
    }

    func expectGone(_ element: XCUIElement, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(element.waitForNonExistence(timeout: timeout), "still present: \(element)", file: file, line: line)
    }

    func eventually(timeout: TimeInterval = 10, _ message: String, file: StaticString = #filePath, line: UInt = #line, _ condition: () -> Bool) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if condition() { return }
            RunLoop.current.run(until: Date().addingTimeInterval(0.2))
        }
        XCTFail(message, file: file, line: line)
    }

    // MARK: Acting

    /// Scrolls the page until the element can be tapped, then taps it.
    func tap(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let target = element(label)
        expect(target, file: file, line: line)
        for _ in 0..<8 where !target.isHittable { app.swipeUp(velocity: .slow) }
        XCTAssertTrue(target.isHittable, "not hittable: \(label)", file: file, line: line)
        target.tap()
    }

    func openTab(_ name: String) { app.tabBars.buttons[name].tap() }

    func openLab(_ row: String) {
        openTab("ラボ")
        tap(row)
    }

    func openItem(_ name: String) {
        tap(name)
        expect(bar(name))
    }

    func goBack() { app.navigationBars.buttons.element(boundBy: 0).tap() }

    /// Drags from the left edge. Under half of the width without speed cancels the pop.
    func swipeBack(to fraction: CGFloat = 0.95, hold: TimeInterval = 0) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: fraction, dy: 0.5))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: hold > 0 ? .slow : .default, thenHoldForDuration: hold)
    }

    // MARK: Debug server of the demo app

    struct ShellState: Decodable {
        let url: String
        let depth: Int
        let live: Int
        let spares: Int
        let hibernated: Int
        let bundle: String
    }

    func shellState(file: StaticString = #filePath, line: UInt = #line) throws -> ShellState {
        try JSONDecoder().decode(ShellState.self, from: XCTUnwrap(debug("state"), "no answer from debug server", file: file, line: line))
    }

    @discardableResult
    func debug(_ path: String) -> Data? { get("http://127.0.0.1:8788/\(path)") }

    func get(_ address: String) -> Data? {
        let done = expectation(description: address)
        var body: Data?
        URLSession.shared.dataTask(with: URL(string: address)!) { data, _, _ in
            body = data
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return body
    }
}
