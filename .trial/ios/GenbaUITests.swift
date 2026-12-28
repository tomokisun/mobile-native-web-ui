import XCTest

/// Run one at a time: the script takes the server down between them.
final class GenbaUITests: XCTestCase {
    override func setUp() { continueAfterFailure = false }
    private let app = XCUIApplication()
    private func see(_ text: String, _ timeout: TimeInterval = 120, line: UInt = #line) {
        let any = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)).firstMatch
        let found = any.waitForExistence(timeout: timeout)
        print("TRIAL \(Date()) \(found ? "OK" : "FAIL") \(text)")
        if !found { print(app.debugDescription.split(separator: "\n").filter { $0.contains("label:") || $0.contains("value:") || $0.contains("WebView") }.map { "TREE \($0)" }.joined(separator: "\n")) }
        XCTAssertTrue(found, text, line: line)
    }
    private func open() { app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS %@", "第40工区")).firstMatch.tap(); see("作業内容 40") }
    private func write(_ text: String) {
        let field = app.webViews.textFields.firstMatch
        field.tap(); field.typeText(text)
        app.webViews.buttons["送信"].tap()
    }

    /// The list did not come within a minute once. Slow, stuck, or a tap that got lost?
    func test0Login() {
        continueAfterFailure = true
        app.launch(); print("TRIAL \(Date()) launched")
        see("ログインしてください", 180); app.webViews.buttons["ログイン"].firstMatch.tap(); print("TRIAL \(Date()) tapped")
        see("第40工区", 60)
        if testRun!.failureCount > 0 {
            see("第40工区", 120)
            let button = app.webViews.buttons["ログイン"].firstMatch
            if button.exists { button.tap(); print("TRIAL \(Date()) tapped again"); see("第40工区", 60) }
        }
    }

    func test1Online() {
        app.launch()
        see("ログインしてください", 120); print("TRIAL buttons \(app.webViews.buttons.matching(identifier: "ログイン").count)"); app.webViews.buttons["ログイン"].firstMatch.tap(); print("TRIAL \(Date()) tapped")
        see("第40工区"); open(); write("hello"); see("hello")
    }
    func test2ServerDown() {
        app.launch()
        see("第40工区", 120); open(); write("offline"); see("送信待ち")
        app.terminate(); app.launch()
        see("第40工区"); open(); see("送信待ち")
    }
    func test3Back() {
        app.launch()
        see("第40工区", 120); open()
        let waiting = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "送信待ち")).firstMatch
        XCTAssertTrue(waiting.waitForNonExistence(timeout: 90)); see("offline")
    }
}
