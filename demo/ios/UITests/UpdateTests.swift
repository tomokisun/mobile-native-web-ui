import XCTest

/// The CI script serves demo/releases on port 8790 (see tools/make-releases.mjs).
final class UpdateTests: DemoTestCase {
    private let server = "http://127.0.0.1:8790"

    private func launch(updatingFrom release: String, reset: Bool) throws {
        let key = try XCTUnwrap(get("\(server)/public-key.txt"), "no release server")
        launch(["-demoUpdateURL", "\(server)/\(release)/release.json", "-demoUpdateKey", String(decoding: key, as: UTF8.self)], reset: reset)
    }

    private func expectBundle(_ version: String, file: StaticString = #filePath, line: UInt = #line) {
        openTab("アカウント")
        expect(element("バンドル \(version)"), file: file, line: line)
    }

    /// The shell also checks by itself at launch, and then a second check finds nothing newer.
    private func install() {
        let result = checkForUpdates()
        XCTAssertTrue(["installed", "upToDate"].contains(result), result)
    }

    private func checkForUpdates() -> String { debug("check-updates").map { String(decoding: $0, as: UTF8.self) } ?? "" }

    func testOTA01_updateRunsFromNextColdStartOnly() throws {
        try launch(updatingFrom: "good", reset: true)
        expectBundle("1.0.0")
        install()
        openTab("商品")
        openItem("トートバッグ 1")
        XCTAssertEqual(try shellState().bundle, "1.0.0")
        app.terminate()
        try launch(updatingFrom: "good", reset: false)
        expectBundle("2.0.0")
        XCTAssertEqual(try shellState().bundle, "2.0.0")
    }

    func testOTA02_wrongSignatureIsNotUsed() throws { try expectUnused("wrong-key", result: "error") }
    func testOTA02_tamperedFileIsNotUsed() throws { try expectUnused("tampered", result: "error") }
    func testOTA03_bundleForNewerShellIsNotUsed() throws { try expectUnused("newer-shell", result: "notEligible") }

    private func expectUnused(_ release: String, result: String) throws {
        try launch(updatingFrom: release, reset: true)
        expectBundle("1.0.0")
        XCTAssertEqual(checkForUpdates(), result)
        app.terminate()
        try launch(updatingFrom: release, reset: false)
        expectBundle("1.0.0")
    }

    func testOTA04_bundleThatCannotStartIsRolledBack() throws {
        try launch(updatingFrom: "broken", reset: true)
        expectBundle("1.0.0")
        install()
        for _ in 0..<2 {
            app.terminate()
            try launch(updatingFrom: "broken", reset: false)
            eventually("the update did not run") { (try? self.shellState())?.bundle == "3.0.0" }
        }
        app.terminate()
        try launch(updatingFrom: "broken", reset: false)
        expectBundle("1.0.0")
    }
}
