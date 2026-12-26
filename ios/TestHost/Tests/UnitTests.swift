@testable import MNWUI
import UserNotifications
import XCTest

@MainActor
final class UnitTests: XCTestCase {
    func testRoutesMatchTheSharedFixture() throws {
        struct Fixture: Decodable {
            struct Case: Decodable { let path: String; let pattern: String?; let params: [String: String] }
            let patterns: [String]
            let cases: [Case]
        }
        let url = Bundle(for: Self.self).url(forResource: "routes", withExtension: "json")!
        let fixture = try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: url))
        let table = RouteTable(routes: fixture.patterns.map { ManifestRoute(pattern: $0, presentation: .push) })
        for item in fixture.cases {
            let match = table.match(item.path + "?q=1")
            XCTAssertEqual(match?.route.pattern, item.pattern, item.path)
            XCTAssertEqual(match?.params ?? [:], item.params, item.path)
        }
    }

    func testLanguagesMatchTheSharedFixture() throws {
        struct Fixture: Decodable {
            struct Case: Decodable {
                let name: String, locales: [String], preferred: [String], chosen: String?, clock: String?
                let locale: String, direction: String, formatLocale: String
            }
            let cases: [Case]
        }
        let url = Bundle(for: Self.self).url(forResource: "locales", withExtension: "json")!
        for item in try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: url)).cases {
            let language = Languages.pick(item.locales, preferred: item.preferred, chosen: item.chosen, clock: item.clock)
            XCTAssertEqual(language?.locale, item.locale, item.name)
            XCTAssertEqual(language?.direction.rawValue, item.direction, item.name)
            XCTAssertEqual(language?.formatLocale, item.formatLocale, item.name)
            XCTAssertEqual(language?.chosen, item.chosen.flatMap { item.locales.contains($0) ? $0 : nil }, item.name)
        }
        XCTAssertNil(Languages.pick([], preferred: ["ar"], chosen: nil, clock: nil))
    }

    func testTitlesOfTheManifestAreTranslated() {
        let button = BarButton(id: "a", accessibilityLabel: "共有", menu: [MenuItem(id: "d", title: "削除")])
        let manifest = Manifest(
            version: 1, bundleVersion: "1", minShellVersion: "1", tabs: [ManifestTab(id: "s", title: "設定", url: "/")],
            routes: [ManifestRoute(pattern: "/", presentation: .tabRoot, options: ScreenOptions(title: "設定", rightButtons: [button]))],
            locales: [ManifestLocale(tag: "ja", strings: [:]), ManifestLocale(tag: "en", strings: ["設定": "Settings", "削除": "Delete"])]
        )
        let english = manifest.translated(to: "en")
        XCTAssertEqual(english.tabs[0].title, "Settings")
        XCTAssertEqual(english.routes[0].options?.title, "Settings")
        XCTAssertEqual(english.routes[0].options?.rightButtons?[0].accessibilityLabel, "共有")
        XCTAssertEqual(english.routes[0].options?.rightButtons?[0].menu?[0].title, "Delete")
        XCTAssertEqual(manifest.translated(to: "ja").tabs[0].title, "設定")
    }

    func testStringsFollowTheLanguage() {
        XCTAssertEqual(ShellStrings.standard(for: "zh-TW").retry, "再試一次")
        XCTAssertEqual(ShellStrings.standard(for: "ar-EG").retry, "إعادة المحاولة")
        XCTAssertEqual(ShellStrings.standard(for: "sw").retry, "Try Again")
    }

    func testContractRoundTrip() throws {
        let options = ScreenOptions(
            title: "x", largeTitle: true, rightButtons: [BarButton(id: "a", style: .prominent, menu: [MenuItem(id: "m", title: "M")])], sheetDetents: [.medium]
        )
        let copy = try ScreenOptions(json: options.json)
        XCTAssertEqual(copy.json as NSDictionary, options.json as NSDictionary)
        XCTAssertThrowsError(try OpenParams(json: ["url": 1])) { XCTAssertEqual(($0 as? BridgeError)?.code, "bad_params") }
        XCTAssertThrowsError(try ImpactParams(json: ["style": "unknown"]))
        XCTAssertNil(try OpenParams(json: ["url": "/", "tappedAt": NSNull()]).tappedAt)
    }

    func testAssetsStayInsideTheirDirectories() throws {
        let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let handler = AssetSchemeHandler(root: root, filesDirectory: root.appending(path: "files"))
        XCTAssertEqual(handler.file(for: "/")?.lastPathComponent, "index.html")
        XCTAssertNil(handler.file(for: "/../secret"))
        XCTAssertNil(handler.file(for: "/__mnwui/files/../../secret"))
        let published = try handler.publish(Data("x".utf8), extension: "txt")
        XCTAssertEqual(try handler.file(for: published).map { try String(contentsOf: $0, encoding: .utf8) }, "x")
    }

    func testStoreBroadcastsAndInvalidates() {
        let store = SharedStore()
        var topics: [String] = []
        store.broadcast = { event, _ in topics.append(event.topic) }
        store["a"] = 1
        store["a"] = nil
        XCTAssertNil(store["a"])
        let entry = { QueryEntry(hash: $0, data: "1", updatedAt: 1) }
        for hash in [#"["item","1"]"#, #"["item"]"#, #"["items"]"#] { store.setQuery(entry(hash), from: nil) }
        store.invalidateQueries(keyPrefix: #"["item"]"#, from: nil)
        XCTAssertNil(store.query(#"["item","1"]"#))
        XCTAssertNil(store.query(#"["item"]"#))
        XCTAssertNotNil(store.query(#"["items"]"#))
        XCTAssertEqual(topics, ["store.changed", "store.changed", "store.queryChanged", "store.queryChanged", "store.queryChanged", "store.queriesInvalidated"])
    }

    func testPhotosAreReadUprightAndNoLargerThanAsked() throws {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let photo = UIGraphicsImageRenderer(size: CGSize(width: 400, height: 200), format: format).image { UIColor.red.setFill(); $0.fill(CGRect(x: 0, y: 0, width: 400, height: 200)) }
        let file = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).jpg")
        defer { try? FileManager.default.removeItem(at: file) }
        try UIImage(cgImage: photo.cgImage!, scale: 1, orientation: .right).jpegData(compressionQuality: 1)!.write(to: file)
        XCTAssertEqual(JPEG(file: file, maxSize: 100)?.size, CGSize(width: 50, height: 100))
        XCTAssertEqual(JPEG(file: file, maxSize: 2048)?.size, CGSize(width: 200, height: 400))
        XCTAssertEqual(JPEG(UIImage(contentsOfFile: file.path)!, maxSize: 100).size, CGSize(width: 50, height: 100))
    }

    func testPartsOfAFile() {
        XCTAssertEqual(AssetSchemeHandler.part("bytes=0-3", of: 10), 0..<4)
        XCTAssertEqual(AssetSchemeHandler.part("bytes=4-", of: 10), 4..<10)
        XCTAssertEqual(AssetSchemeHandler.part("bytes=-3", of: 10), 7..<10)
        XCTAssertEqual(AssetSchemeHandler.part("bytes=8-99", of: 10), 8..<10)
        for whole in [nil, "bytes=10-", "bytes=5-2", "bytes=0-1,3-4", "bytes=-", "lines=0-1"] { XCTAssertNil(AssetSchemeHandler.part(whole, of: 10), whole ?? "nil") }
    }

    func testKeychain() throws {
        let storage = KeychainStorage(service: "test")
        let screen = ScreenHandle(url: "/", route: "/", presentation: .push, openerID: nil)
        try storage.set(StorageSetParams(key: "k", value: "1"), from: screen)
        try storage.set(StorageSetParams(key: "k", value: "2"), from: screen)
        XCTAssertEqual(try storage.get(StorageKeyParams(key: "k"), from: screen).value, "2")
        try storage.remove(StorageKeyParams(key: "k"), from: screen)
        XCTAssertNil(try storage.get(StorageKeyParams(key: "k"), from: screen).value)
    }

    func testRegistrationAnswersEveryCaller() async throws {
        let push = PushNotifications.shared
        let register = { () async throws -> [Task<String, Error>] in
            let calls = [Task { try await push.register() }, Task { try await push.register() }]
            while push.waiting.count < 2 { await Task.yield() }
            return calls
        }
        var calls = try await register()
        push.didRegister(deviceToken: Data([0x0a, 0xff]))
        for call in calls { let token = try await call.value; XCTAssertEqual(token, "0aff") }

        calls = try await register()
        push.didFailToRegister(error: URLError(.notConnectedToInternet))
        for call in calls {
            let result = await call.result
            XCTAssertThrowsError(try result.get()) { XCTAssertEqual(($0 as? BridgeError)?.code, "unavailable") }
        }
    }

    func testNotificationPayload() {
        let content = UNMutableNotificationContent()
        content.title = "t"
        content.userInfo = ["aps": ["alert": "t"], "url": "/items/1", "order": ["id": 7]]
        let payload = NotificationPayload(UNNotificationRequest(identifier: "n", content: content, trigger: nil))
        let expected: [String: Any] = ["id": "n", "title": "t", "url": "/items/1", "data": ["url": "/items/1", "order": ["id": 7]] as [String: Any]]
        XCTAssertEqual(payload.json as NSDictionary, expected as NSDictionary)
    }

    func testDeepLinksBecomeRoutes() {
        XCTAssertEqual(Shell.route(from: URL(string: "myapp://items/1?x=a%20b")!), "/items/1?x=a%20b")
        XCTAssertEqual(Shell.route(from: URL(string: "https://example.com/items/1")!), "/items/1")
        XCTAssertEqual(Shell.route(from: URL(string: "https://example.com")!), "/")
    }
}
