import XCTest

/// Real notifications, sent by `simctl push` through push-server.py.
final class NotificationTests: XCTestCase {
    private let app = XCUIApplication()
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() { continueAfterFailure = false }

    private func push(title: String, url: String) throws {
        var request = URLRequest(url: URL(string: "http://127.0.0.1:8790")!)
        request.httpMethod = "POST"
        // `simctl push` once took 90 seconds on a simulator that stood still.
        request.timeoutInterval = 180
        request.httpBody = try JSONSerialization.data(withJSONObject: ["aps": ["alert": ["title": title, "body": "本文"]], "url": url, "order": 7] as [String: Any])
        let sent = expectation(description: "simctl push")
        URLSession.shared.dataTask(with: request) { data, response, error in
            XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, "\(error as Any) \(data.map { String(decoding: $0, as: UTF8.self) } ?? "")")
            sent.fulfill()
        }.resume()
        wait(for: [sent], timeout: 190)
    }

    private func expectText(_ parts: String..., line: UInt = #line) {
        let match = NSCompoundPredicate(andPredicateWithSubpredicates: parts.map { NSPredicate(format: "label CONTAINS %@", $0) })
        XCTAssertTrue(app.webViews.staticTexts.matching(match).firstMatch.waitForExistence(timeout: 60), "\(parts)\n\(app.debugDescription)", line: line)
    }

    private func tapRow(_ label: String, line: UInt = #line) {
        let row = app.webViews.buttons[label].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 120), app.debugDescription, line: line)
        row.tap()
    }

    /// A banner leaves after a few seconds, which a busy simulator can miss. The notification is then in the notification centre.
    private func tapNotification(_ title: String, line: UInt = #line) {
        let notification = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        if !notification.waitForExistence(timeout: 15) {
            let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0))
            top.press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)))
        }
        XCTAssertTrue(notification.waitForExistence(timeout: 15), springboard.debugDescription, line: line)
        notification.tap()
    }

    /// Reports a wrong badge without ending the test, which has more to say.
    private func checkBadge(_ icon: XCUIElement, shows: Bool, line: UInt = #line) {
        continueAfterFailure = true
        XCTAssertEqual("\(icon.value ?? "")".contains("3"), shows, "badge: \(icon.value ?? "none"), \(icon.label)", line: line)
        continueAfterFailure = false
    }

    func testNotificationsArriveOpenTheirScreenAndSetTheBadge() throws {
        app.launchArguments = ["-notifications"]
        app.launch()
        tapRow("許可")
        let allow = springboard.alerts.buttons.matching(NSPredicate(format: "label IN {'許可', 'Allow'}")).firstMatch
        if allow.waitForExistence(timeout: 15) { allow.tap() }
        expectText("done \"granted\"")

        tapRow("バッジ")
        expectText("done")

        // In front: the notification opens its screen, and the one that was visible has heard of it.
        try push(title: "前面", url: "/notifications?from=front")
        tapNotification("前面")
        expectText("opened", "from=front")
        app.navigationBars.buttons.firstMatch.tap()
        expectText("received", "前面", "\"order\":7")

        // In the background.
        XCUIDevice.shared.press(.home)
        let icon = springboard.icons["TestHost"].firstMatch
        XCTAssertTrue(icon.waitForExistence(timeout: 30))
        checkBadge(icon, shows: true)
        try push(title: "背面", url: "https://example.com/notifications?from=back")
        tapNotification("背面")
        expectText("opened", "from=back")

        // Not running: the tap launches the app.
        app.terminate()
        try push(title: "停止中", url: "/notifications?from=cold")
        tapNotification("停止中")
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 60))
        expectText("opened", "from=cold")

        tapRow("消去")
        expectText("done")
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(icon.waitForExistence(timeout: 30))
        checkBadge(icon, shows: false)
    }
}
