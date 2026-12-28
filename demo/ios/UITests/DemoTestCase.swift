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
        if let run = testRun, run.totalFailureCount > 0 { print("measured: \(name) began \(run.startDate.map { "\($0)" } ?? "?")") }
        if let run = testRun, run.totalFailureCount > 0, app?.state == .runningForeground {
            print("=== screen at failure of \(name)\n\(app.debugDescription.prefix(9000))")
            print("the page got: \(debug("touches").map { String(decoding: $0, as: UTF8.self) } ?? "no answer")")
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

    /// How long an answer may take. A simulator that has booted within the last quarter of an hour stands still for up to
    /// a minute at a time. Answers that took long are in the log, so that a slow app is still noticed.
    static let patience: TimeInterval = 90

    private func timed(_ file: StaticString, _ line: UInt, _ waiting: () -> Bool) -> Bool {
        let began = Date()
        let isDone = waiting()
        let seconds = Int(Date().timeIntervalSince(began))
        let place = "\(file)".split(separator: "/").last ?? ""
        if isDone, seconds >= 10 { print("measured: \(name) waited \(seconds) s at \(place):\(line)") }
        return isDone
    }

    /// On a simulator iOS itself now and then cancels a tap, about 190 ms after it began. That also happens on its own
    /// parts, such as the tab bar, and leaves the app nothing to answer. So a tap that changed nothing is made again
    /// if iOS cancelled it, and the log says so.
    private func afterTap(_ timeout: TimeInterval, _ wait: (TimeInterval) -> Bool) -> Bool {
        let first = min(timeout, 5)
        if wait(first) { return true }
        guard timeout > first else { return false }
        let point = debug("cancelled-tap").map { String(decoding: $0, as: UTF8.self).split(separator: " ").compactMap { Double($0) } }
        if let point, point.count == 2 {
            print("measured: \(name) taps \(point) again, because iOS cancelled the tap")
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: point[0], dy: point[1])).tap()
        }
        return wait(timeout - first)
    }

    func expect(_ element: XCUIElement, timeout: TimeInterval = DemoTestCase.patience, _ message: String = "", file: StaticString = #filePath, line: UInt = #line) {
        let isThere = timed(file, line) { afterTap(timeout) { element.waitForExistence(timeout: $0) } }
        XCTAssertTrue(isThere, "\(message) not found: \(element)", file: file, line: line)
    }

    func expectGone(_ element: XCUIElement, timeout: TimeInterval = DemoTestCase.patience, file: StaticString = #filePath, line: UInt = #line) {
        let isGone = timed(file, line) { afterTap(timeout) { element.waitForNonExistence(timeout: $0) } }
        XCTAssertTrue(isGone, "still present: \(element)", file: file, line: line)
    }

    /// A busy simulator sometimes misses the first press.
    func goHome() {
        for _ in 1...3 {
            XCUIDevice.shared.press(.home)
            let deadline = Date().addingTimeInterval(Self.patience / 3)
            while Date() < deadline {
                if app.state != .runningForeground { return }
                RunLoop.current.run(until: Date().addingTimeInterval(0.2))
            }
        }
        XCTFail("the app stays in front")
    }

    func eventually(timeout: TimeInterval = DemoTestCase.patience, _ message: String, file: StaticString = #filePath, line: UInt = #line, _ condition: () -> Bool) {
        let isTrue = timed(file, line) {
            afterTap(timeout) {
                let deadline = Date().addingTimeInterval($0)
                while Date() < deadline {
                    if condition() { return true }
                    RunLoop.current.run(until: Date().addingTimeInterval(0.2))
                }
                return false
            }
        }
        XCTAssertTrue(isTrue, message, file: file, line: line)
    }

    // MARK: Acting

    /// Scrolls the page until the element can be tapped, then taps it.
    func tap(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let target = element(label)
        expect(target, file: file, line: line)
        waitUntilStill(file: file, line: line)
        for _ in 0..<8 where !isUncovered(target) { scrollDown() }
        XCTAssertTrue(target.isHittable, "not hittable: \(label)", file: file, line: line)
        target.tap()
    }

    /// UIKit drops touches while a screen slides in, and XCUITest does not always wait for that on a slow machine.
    private func waitUntilStill(file: StaticString, line: UInt) {
        eventually("the screen is still moving", file: file, line: line) {
            // An app that does not answer is left to the test itself.
            self.debug("state").flatMap { try? JSONDecoder().decode(ShellState.self, from: $0) }?.moving != true
        }
    }

    /// For what moves without the shell, such as a page that takes on another text size or the photo picker of iOS.
    func waitUntilStill(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        eventually("still moving: \(element)", file: file, line: line) {
            let frame = element.frame
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
            return element.frame == frame
        }
    }

    /// Taps a field and waits for its keyboard.
    func focus(_ field: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        expect(field, file: file, line: line)
        waitUntilStill(file: file, line: line)
        field.tap()
        expect(app.keyboards.firstMatch, "after a tap on a field:", file: file, line: line)
    }

    /// Where the tab bar or the keyboard starts.
    private var visibleBottom: CGFloat {
        [app.keyboards.firstMatch, app.tabBars.firstMatch].filter(\.exists).map(\.frame.minY).min() ?? app.frame.maxY
    }

    /// `isHittable` is also true for page content that lies under the translucent tab bar.
    private func isUncovered(_ target: XCUIElement) -> Bool { target.isHittable && target.frame.midY < visibleBottom }

    /// Drags inside the page, clear of the bars and the keyboard.
    func scrollDown() {
        let bottom = visibleBottom / app.frame.height
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: bottom - 0.08))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25)))
    }

    /// Dragging the page into the keyboard closes it, as in native apps.
    func closeKeyboard(file: StaticString = #filePath, line: UInt = #line) {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        expectGone(app.keyboards.firstMatch, file: file, line: line)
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
        let moving: Bool
        let dark: Bool
    }

    func shellState(file: StaticString = #filePath, line: UInt = #line) throws -> ShellState {
        try JSONDecoder().decode(ShellState.self, from: XCTUnwrap(debug("state"), "no answer from debug server", file: file, line: line))
    }

    @discardableResult
    func debug(_ path: String) -> Data? { get("http://127.0.0.1:8788/\(path)") }

    @discardableResult
    func get(_ address: String) -> Data? {
        let done = expectation(description: address)
        var body: Data?
        // A slow runner can keep the app from answering for a while.
        URLSession.shared.dataTask(with: URLRequest(url: URL(string: address)!, timeoutInterval: 30)) { data, _, _ in
            body = data
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 35)
        return body
    }
}
