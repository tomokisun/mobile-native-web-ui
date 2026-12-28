import Network
import XCTest

final class OfflineTests: DemoTestCase {
    /// The CI script points the simulator at a dead proxy for this test only.
    func testOFF01_opensWithoutNetwork() throws {
        let failed = expectation(description: "outside is unreachable")
        URLSession.shared.dataTask(with: URL(string: "https://example.com/")!) { _, _, error in
            if error != nil { failed.fulfill() }
        }.resume()
        wait(for: [failed], timeout: 30)
        launch()
        openItem("トートバッグ 1")
        expect(element("お気に入り"))
        openLab("UIキット")
        expect(bar("UIキット"))
    }

    func testOFF02_networkErrorIsNativeAndRetryRecovers() throws {
        launch()
        openLab("お知らせ")
        let retry = app.buttons["再試行"]
        expect(retry)
        XCTAssertFalse(app.webViews.buttons["再試行"].exists, "the error screen must be native")
        let server = try NewsServer(text: "新しいお知らせです")
        defer { server.stop() }
        retry.tap()
        expect(text(containing: "新しいお知らせです"))
        expectGone(retry)
    }
}

/// Answers every request on 127.0.0.1:8787 with the same text, or hangs up in the middle of it.
final class NewsServer {
    private let listener: NWListener

    init(text: String, contentType: String = "text/plain", isCut: Bool = false) throws {
        listener = try NWListener(using: .tcp, on: 8787)
        listener.newConnectionHandler = { connection in
            connection.start(queue: .global())
            connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { _, _, _, _ in
                let head = "HTTP/1.1 200 OK\r\nContent-Type: \(contentType); charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: \(text.utf8.count * (isCut ? 2 : 1))\r\nConnection: close\r\n\r\n"
                connection.send(content: Data((head + text).utf8), completion: .contentProcessed { _ in connection.cancel() })
            }
        }
        listener.start(queue: .global())
    }

    func stop() { listener.cancel() }
}
