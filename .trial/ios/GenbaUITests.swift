import XCTest

/// Run one at a time: the script takes the server down between them.
final class GenbaUITests: XCTestCase {
    private let app = XCUIApplication()
    private func see(_ text: String, _ timeout: TimeInterval = 60, line: UInt = #line) {
        let any = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)).firstMatch
        XCTAssertTrue(any.waitForExistence(timeout: timeout), "\(text)\n\(app.webViews.debugDescription.prefix(3000))", line: line)
    }
    private func open() { app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS %@", "第40工区")).firstMatch.tap(); see("作業内容 40") }
    private func write(_ text: String) {
        let field = app.webViews.textFields.firstMatch
        field.tap(); field.typeText(text)
        app.webViews.buttons["送信"].tap()
    }

    func test1Online() {
        app.launch()
        see("ログインしてください", 120); app.webViews.buttons["ログイン"].tap()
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
