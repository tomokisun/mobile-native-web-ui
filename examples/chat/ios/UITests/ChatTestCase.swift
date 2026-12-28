import XCTest

class ChatTestCase: XCTestCase {
    var app: XCUIApplication!
    let server = ChatServer()

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
        server.setOnline(true)
    }

    override func tearDown() {
        // The log is the only record some readers can open, so a failure carries the screen.
        if let run = testRun, run.totalFailureCount > 0, app?.state == .runningForeground {
            print("=== screen at failure of \(name)\n\(app.debugDescription.prefix(7000))\n=== end of screen")
            picture("failure-\(name.filter(\.isLetter))")
        }
        app?.terminate()
        super.tearDown()
    }

    func launch(fresh: Bool = true) {
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(ja)", "-AppleLocale", "ja_JP"] + (fresh ? ["-startsFresh", "YES"] : [])
        app.launch()
    }

    // MARK: Finding

    var field: XCUIElement { app.webViews.textViews["メッセージ"] }
    var sendButton: XCUIElement { app.webViews.buttons["送信"] }
    func button(_ label: String) -> XCUIElement { app.webViews.buttons[label] }
    func row(_ name: String, showing text: String? = nil) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", name, text ?? name)).firstMatch
    }

    func visibleTexts() -> [String] {
        guard let snapshot = try? app.snapshot() else { return [] }
        let area = app.frame.insetBy(dx: 0, dy: 150)
        func texts(_ element: XCUIElementSnapshot) -> [String] {
            (element.elementType == .staticText && area.contains(element.frame) ? [element.label] : []) + element.children.flatMap(texts)
        }
        return texts(snapshot)
    }

    /// The share of the messages' area that is not background. Reading hundreds of messages through
    /// accessibility takes longer than XCTest waits.
    func inkOnScreen() -> Double {
        let image = XCUIScreen.main.screenshot().image.cgImage!
        let area = CGRect(x: 0, y: image.height / 5, width: image.width, height: image.height * 3 / 5)
        let side = 100
        var pixels = [UInt8](repeating: 0, count: side * side)
        let context = CGContext(data: &pixels, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
        context.draw(image.cropping(to: area)!, in: CGRect(x: 0, y: 0, width: side, height: side))
        return Double(pixels.filter { $0 < 245 }.count) / Double(pixels.count)
    }

    // MARK: Acting

    /// A message sent while the app was closed moves its row up, so such a test waits for the row `showing` it.
    func openRoom(_ name: String, showing text: String? = nil) {
        expect(row(name, showing: text), timeout: 90)
        row(name).tap()
        // The first launch after the simulator started can lose a tap.
        if !app.navigationBars[name].waitForExistence(timeout: 20), row(name).isHittable { row(name).tap() }
        expect(app.navigationBars[name], timeout: 90)
    }

    /// In its first minutes a simulator can deliver the button a minute late. The app then leaves within seconds,
    /// so what it has to do in the background is timed from there. Another press would open the app switcher.
    func goHome(file: StaticString = #filePath, line: UInt = #line) {
        let pressed = Date()
        XCUIDevice.shared.press(.home)
        eventually("still in the foreground", timeout: 180, file: file, line: line) { self.app.state != .runningForeground }
        print("measured: \(name) left \(Int(Date().timeIntervalSince(pressed))) s after Home")
    }

    func goBack() { app.navigationBars.buttons.element(boundBy: 0).tap() }
    func type(_ text: String) { app.typeText(text) }

    func openKeyboard(file: StaticString = #filePath, line: UInt = #line) {
        field.tap()
        let keyboard = app.keyboards.firstMatch
        expect(keyboard, file: file, line: line)
        eventually("the field is behind the keyboard: \(field.frame), \(keyboard.frame)", timeout: 5, file: file, line: line) {
            self.field.frame.maxY <= keyboard.frame.minY + 1 && self.field.frame.maxY > keyboard.frame.minY - 80
        }
    }

    // MARK: Asserting

    func expect(_ element: XCUIElement, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: timeout), "not found: \(element)", file: file, line: line)
    }

    /// In view between the bar and the text field.
    func expectReadable(_ text: String, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
        // The server keeps what an earlier run of the test wrote.
        let messages = app.webViews.staticTexts.matching(identifier: text)
        expect(messages.firstMatch, timeout: timeout, file: file, line: line)
        let message = messages.element(boundBy: messages.count - 1)
        eventually("\(text) is out of view: \(message.frame), field \(field.frame)", timeout: 5, file: file, line: line) {
            message.frame.maxY <= self.field.frame.minY + 1 && message.frame.minY >= self.app.navigationBars.firstMatch.frame.maxY - 1
        }
    }

    func eventually(_ message: @autoclosure () -> String, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line, _ condition: () -> Bool) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if condition() { return }
            RunLoop.current.run(until: Date().addingTimeInterval(0.2))
        }
        XCTFail(message(), file: file, line: line)
    }

    /// Saved where `run-tests.sh` says.
    func picture(_ name: String) {
        guard let directory = ProcessInfo.processInfo.environment["PICTURES"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(filePath: directory).appending(path: "\(name).png"))
    }
}

/// The `/test/` side of the server in `../server`.
struct ChatServer {
    struct State: Decodable {
        struct Room: Decodable { let id: String; let last: Message; let unread: Int }
        struct Message: Decodable { let text: String?; let picture: Picture? }
        struct Picture: Decodable { let url: String }
        let rooms: [Room]
        let requests: [String]
        let sockets: Int
    }

    func say(_ text: String, in room: String, count: Int = 1, everyMs: Int = 0) {
        call("say", ["roomId": room, "sender": "伊藤", "text": text, "count": count, "everyMs": everyMs])
    }

    func setOnline(_ online: Bool) { call("network", ["online": online]) }

    var state: State? { call("state").flatMap { try? JSONDecoder().decode(State.self, from: $0) } }
    var requests: [String] { state?.requests ?? [] }
    var sockets: Int { state?.sockets ?? -1 }
    private func room(_ id: String) -> State.Room? { state?.rooms.first { $0.id == id } }
    func lastText(in id: String) -> String? { room(id)?.last.text }
    func lastIsPicture(in id: String) -> Bool { room(id)?.last.picture != nil }
    func unread(in id: String) -> Int? { room(id)?.unread }

    @discardableResult
    private func call(_ path: String, _ body: [String: Any]? = nil) -> Data? {
        var request = URLRequest(url: URL(string: "http://127.0.0.1:8791/test/\(path)")!)
        if let body {
            request.httpMethod = "POST"
            request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        let done = DispatchSemaphore(value: 0)
        var answer: Data?
        URLSession.shared.dataTask(with: request) { data, _, _ in answer = data; done.signal() }.resume()
        _ = done.wait(timeout: .now() + 10)
        return answer
    }
}
