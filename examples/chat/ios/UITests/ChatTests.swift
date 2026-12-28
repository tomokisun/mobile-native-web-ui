import XCTest

/// What a person does with a chat app, against the server in `../server`. The server and the app keep
/// what earlier tests wrote, as they would for a person, so every test uses words of its own.
final class ChatTests: ChatTestCase {
    func testOpensAtTheNewestMessage() {
        server.say("いちばん新しい", in: "team")
        launch()
        openRoom("開発チーム", showing: "いちばん新しい")
        expectReadable("いちばん新しい")
        XCTAssertLessThanOrEqual(field.frame.maxY, app.frame.maxY)
        picture("room")
    }

    func testNewestMessageStaysAboveTheKeyboard() {
        server.say("キーボードの前", in: "ito")
        launch()
        openRoom("伊藤", showing: "キーボードの前")
        expectReadable("キーボードの前")
        openKeyboard()
        expectReadable("キーボードの前")
        picture("keyboard")

        // The keyboard stays for the next message.
        type("test 1")
        sendButton.tap()
        expectReadable("test 1")
        XCTAssertTrue(app.keyboards.firstMatch.exists, "sending closed the keyboard")
        type("test 2")
        sendButton.tap()
        expectReadable("test 2")
        eventually("not delivered") { self.server.lastText(in: "ito") == "test 2" }
    }

    func testFieldIsAboveTheKeyboardFurtherUp() {
        launch()
        openRoom("開発チーム")
        expect(field)
        app.swipeDown()
        app.swipeDown()
        expect(button("最新のメッセージへ"))
        openKeyboard()
        picture("keyboard-further-up")
    }

    func testFollowsMessagesAsTheyCome() {
        launch()
        openRoom("伊藤")
        expect(field)
        server.say("連投", in: "ito", count: 40, everyMs: 50)
        expectReadable("連投 40", timeout: 20)
    }

    func testStaysInPlaceWhileMessagesCome() {
        launch()
        openRoom("開発チーム")
        expect(field)
        app.swipeDown()
        let pill = button("最新のメッセージへ")
        expect(pill)
        RunLoop.current.run(until: Date().addingTimeInterval(2))
        let seen = app.webViews.staticTexts.allElementsBoundByIndex.first { $0.frame.minY > app.frame.midY - 100 && $0.frame.maxY < field.frame.minY }!
        let (label, before) = (seen.label, seen.frame)
        server.say("上を読んでいる間", in: "team", count: 5)
        expect(app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS '最新のメッセージへ'")).firstMatch)
        RunLoop.current.run(until: Date().addingTimeInterval(2))
        XCTAssertEqual(seen.label, label)
        XCTAssertEqual(seen.frame.minY, before.minY, accuracy: 1)
        pill.tap()
        expectReadable("上を読んでいる間 5")
    }

    func testReadsOldMessages() {
        launch()
        openRoom("営業部")
        expect(field)
        for _ in 0..<12 { app.swipeDown(velocity: .fast) }
        picture("old-messages")
        eventually("the page is empty") { self.inkOnScreen() > 0.05 }
        XCTAssertGreaterThan(server.requests.filter { $0.contains("/rooms/sales/messages?before=") }.count, 1)
    }

    func testUnreadInTheListAfterAMessageElsewhere() {
        launch()
        openRoom("家族")
        expect(field)
        server.say("別の部屋", in: "person-3")
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        goBack()
        expect(row("高橋", showing: "別の部屋"))
        openRoom("高橋")
        expectReadable("別の部屋")
        eventually("still unread") { self.server.unread(in: "person-3") == 0 }
        goBack()
        expect(row("高橋", showing: "別の部屋"))
        picture("rooms")
    }

    func testOfflineMessagesSurviveTheEndOfTheApp() {
        launch()
        openRoom("家族")
        expect(field)
        server.setOnline(false)
        expect(app.navigationBars["接続中…"])
        openKeyboard()
        for text in ["offline 1", "offline 2"] {
            type(text)
            sendButton.tap()
            expectReadable(text)
        }
        XCTAssertEqual(app.webViews.images.matching(identifier: "送信待ち").count, 2)
        picture("offline")
        app.terminate()

        launch()
        expect(row("家族"))
        server.setOnline(true)
        eventually("not delivered", timeout: 30) { self.server.lastText(in: "family") == "offline 2" }
        openRoom("家族")
        expectReadable("offline 2")
        XCTAssertFalse(app.webViews.images["送信待ち"].exists)
    }

    func testHomeAfterReading() {
        launch()
        openRoom("開発チーム")
        expect(field)
        for _ in 0..<4 { app.swipeDown(velocity: .fast) }
        RunLoop.current.run(until: Date().addingTimeInterval(3))
        var seen: [String] = []
        eventually("the page is empty", timeout: 60) { seen = self.visibleTexts(); return seen.count > 3 }
        leave("reading", app)
    }

    func testHome() {
        launch()
        openRoom("伊藤")
        expect(field)
        leave("room", app)
    }

    func testHomeFromSettings() {
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        settings.launch()
        expect(settings.cells.firstMatch, timeout: 60)
        leave("settings", settings)
        settings.terminate()
    }

    private func leave(_ name: String, _ app: XCUIApplication) {
        let stamp = DateFormatter()
        stamp.dateFormat = "HH:mm:ss.SSS"
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        func say(_ text: String) { print("\nhome: \(stamp.string(from: Date())) \(text)") }
        var last = ""
        func hasLeft(within seconds: TimeInterval) -> Bool {
            let began = Date()
            while Date().timeIntervalSince(began) < seconds {
                let now = "app=\(app.state.rawValue) springboard=\(springboard.state.rawValue) sockets=\(server.sockets)"
                if now != last { say(now); last = now }
                if app.state != .runningForeground { return true }
                RunLoop.current.run(until: Date().addingTimeInterval(0.2))
            }
            return false
        }
        say("case \(name)")
        say("press")
        XCUIDevice.shared.press(.home)
        say("pressed")
        if hasLeft(within: 40) {
            say("left")
            RunLoop.current.run(until: Date().addingTimeInterval(5))
            return say("sockets=\(server.sockets)")
        }
        say("STUCK")
        picture("stuck-\(name)-\(Int(Date().timeIntervalSince1970))")
        if let directory = ProcessInfo.processInfo.environment["PICTURES"] { try? "".write(toFile: "\(directory)/stuck", atomically: true, encoding: .utf8) }
        _ = hasLeft(within: 15)
        say("press-again")
        XCUIDevice.shared.press(.home)
        _ = hasLeft(within: 20)
        say("end")
        XCTFail("stuck")
    }

    func testComesBackFromTheBackground() {
        launch()
        openRoom("伊藤")
        expect(field)
        XCUIDevice.shared.press(.home)
        eventually("connected in the background", timeout: 20) { self.server.sockets == 0 }
        server.say("離れている間", in: "ito", count: 3)
        app.activate()
        expectReadable("離れている間 3", timeout: 60)
    }

    func testReturnsToTheSamePlaceAfterTheEndOfTheApp() {
        launch()
        openRoom("開発チーム")
        expect(field)
        for _ in 0..<4 { app.swipeDown(velocity: .fast) }
        RunLoop.current.run(until: Date().addingTimeInterval(3))
        var seen: [String] = []
        eventually("the page is empty", timeout: 60) { seen = self.visibleTexts(); return seen.count > 3 }
        XCUIDevice.shared.press(.home)
        // The first time after the simulator started takes long.
        eventually("still in the foreground", timeout: 60) { self.app.state != .runningForeground }
        // The system saves the screens some time after.
        RunLoop.current.run(until: Date().addingTimeInterval(10))
        app.terminate()
        launch(fresh: false)
        expect(app.navigationBars["開発チーム"], timeout: 60)
        eventually("another place: \(seen) became \(visibleTexts())", timeout: 60) { Set(self.visibleTexts()).intersection(seen).count >= 3 }
        picture("restored")
    }

    func testSendsAPicture() {
        launch()
        openRoom("家族")
        expect(field)
        button("写真を送る").tap()
        app.buttons["写真を選ぶ"].tap()
        let photo = app.images.matching(NSPredicate(format: "identifier BEGINSWITH 'PXGGridLayout'")).firstMatch
        expect(photo, timeout: 30)
        photo.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        let done = app.buttons["追加"].exists ? app.buttons["追加"] : app.buttons["Add"]
        if done.waitForExistence(timeout: 5) { done.tap() }
        eventually("not delivered", timeout: 30) { self.server.lastIsPicture(in: "family") }
        let sent = button("写真").firstMatch
        expect(sent)
        picture("picture")
    }

    func testMenuOfAMessage() {
        server.say("長押しする", in: "ito")
        launch()
        openRoom("伊藤", showing: "長押しする")
        expectReadable("長押しする")
        app.webViews.staticTexts["長押しする"].press(forDuration: 1)
        let copy = app.buttons["コピー"]
        expect(copy)
        picture("menu")
        copy.tap()
        openKeyboard()
        // The system asks a person before a test may read the clipboard, but not before they paste.
        field.press(forDuration: 1)
        let paste = app.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", ["ペースト", "Paste"])).firstMatch
        expect(paste)
        paste.tap()
        eventually("not copied: \(field.value ?? "")") { self.field.value as? String == "長押しする" }
        // Leaves no draft for the next test.
        sendButton.tap()
        eventually("not sent") { self.field.value as? String != "長押しする" }
    }
}
