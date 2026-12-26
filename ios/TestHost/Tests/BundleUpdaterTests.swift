import CryptoKit
@testable import MNWUI
import XCTest

final class BundleUpdaterTests: XCTestCase {
    private typealias Files = [String: Data]

    private final class Server: @unchecked Sendable {
        var files: [String: Data] = [:]
        var requested: [String] = []

        func fetch(_ path: String) throws -> Data {
            requested.append(path)
            guard let data = files[path] else { throw UpdateError.http(404) }
            return data
        }
    }

    private let key = P256.Signing.PrivateKey()
    private let server = Server()
    private var root: URL!
    private var directory: URL { root.appending(path: "updates") }
    private var embeddedDirectory: URL { root.appending(path: "embedded") }
    private let embedded = BundleUpdaterTests.files("1.0.0")

    override func setUpWithError() throws {
        root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        for (path, data) in embedded {
            let file = embeddedDirectory.appending(path: path)
            try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: file)
        }
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: root)
    }

    private static func files(_ version: String) -> Files {
        ["mnwui.json": #"{"bundleVersion":"\#(version)"}"#, "index.html": "<!doctype html>", "assets/app.js": "run('\(version)')"].mapValues { Data($0.utf8) }
    }

    private func deflate(_ data: Data) -> Data { try! (data as NSData).compressed(using: .zlib) as Data }

    private func release(_ files: Files, at: Double, rollout: Double = 1, minShell: String = "0.1.0") -> Release {
        for data in files.values { server.files["files/\(BundleUpdater.sha256(data))"] = deflate(data) }
        return Release(version: 1, bundleVersion: "x", minShellVersion: minShell, createdAt: at, rollout: rollout,
                       files: files.map { ReleaseFile(path: $0, sha256: BundleUpdater.sha256($1), size: $1.count) })
    }

    private func serve(_ releases: Release...) throws {
        let feed = try ReleaseFeed(releases: releases.map { release in
            let payload = try JSONSerialization.data(withJSONObject: release.json)
            return SignedRelease(payload: payload.base64EncodedString(), signatures: [try key.signature(for: payload).derRepresentation.base64EncodedString()])
        })
        server.files[BundleUpdater.feed] = try JSONSerialization.data(withJSONObject: feed.json)
    }

    /// A new updater stands for a new process.
    private func process(builtAt: Double = 100) throws -> BundleUpdater {
        let server = server
        return try BundleUpdater(
            directory: directory, publicKey: key.publicKey.derRepresentation.base64EncodedString(), shellVersion: "0.1.0",
            embedded: embeddedDirectory, embeddedBuiltAt: builtAt
        ) { try server.fetch($0) }
    }

    private func version(_ bundle: URL?) throws -> String? {
        guard let bundle else { return nil }
        let data = try Data(contentsOf: bundle.appending(path: "mnwui.json"))
        return (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["bundleVersion"] as? String
    }

    private func assertThrows(_ expected: UpdateError, _ updater: BundleUpdater, line: UInt = #line) async {
        do {
            _ = try await updater.check()
            XCTFail("no error", line: line)
        } catch {
            XCTAssertEqual(error as? UpdateError, expected, line: line)
        }
    }

    func testInstallsAtTheNextLaunchAndDownloadsOnlyChanges() async throws {
        try serve(release(Self.files("1.1.0"), at: 200))
        let first = try process()
        XCTAssertNil(first.launch())
        let results = [try await first.check(), try await first.check()]
        XCTAssertEqual(results, [.installed, .upToDate])
        XCTAssertFalse(server.requested.contains("files/\(BundleUpdater.sha256(embedded["index.html"]!))"))
        XCTAssertEqual(server.requested.count { $0.hasPrefix("files/") }, 2)
        XCTAssertEqual(try version(process().launch()), "1.1.0")
    }

    func testReturnsToThePreviousBundleWhenTheFirstScreenNeverDraws() async throws {
        try serve(release(Self.files("1.1.0"), at: 200))
        var updater = try process()
        _ = updater.launch()
        _ = try await updater.check()
        updater = try process()
        _ = updater.launch()
        updater.confirm()
        try serve(release(Self.files("1.2.0"), at: 300))
        _ = try await updater.check()
        for _ in 0..<BundleUpdater.maxAttempts { XCTAssertEqual(try version(process().launch()), "1.2.0") }
        updater = try process()
        XCTAssertEqual(try version(updater.launch()), "1.1.0")
        XCTAssertEqual([updater.takeReverted(), updater.takeReverted()], [true, false])
        // Signing the same files again does not bring them back.
        try serve(release(Self.files("1.2.0"), at: 400))
        let result = try await updater.check()
        XCTAssertEqual(result, .rejected)
        updater.confirm()
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directory.appending(path: "bundles").path).count, 1)
        XCTAssertEqual(try version(process().launch()), "1.1.0")
    }

    func testRejectsForeignSignaturesAndBrokenFiles() async throws {
        let target = release(Self.files("1.1.0"), at: 200)
        try serve(target)
        let updater = try process()
        _ = updater.launch()
        server.files["files/\(target.files.first { $0.path == "assets/app.js" }!.sha256)"] = deflate(Data("evil".utf8))
        await assertThrows(.mismatch("assets/app.js"), updater)
        try serve(release(Self.files("1.1.0").merging(["../../x": Data("evil".utf8)]) { $1 }, at: 200))
        await assertThrows(.unsafePath("../../x"), updater)
        let foreign = try P256.Signing.PrivateKey().signature(for: Data("{}".utf8)).derRepresentation.base64EncodedString()
        let feed = ReleaseFeed(releases: [SignedRelease(payload: Data("{}".utf8).base64EncodedString(), signatures: [foreign])])
        server.files[BundleUpdater.feed] = try JSONSerialization.data(withJSONObject: feed.json)
        await assertThrows(.badSignature, updater)
        XCTAssertNil(try process().launch())
    }

    func testTakesTheFirstEligibleRelease() async throws {
        try serve(
            release(Self.files("3.0.0"), at: 400, minShell: "0.2.0"), release(Self.files("2.0.0"), at: 300, rollout: 0), release(Self.files("1.1.0"), at: 200)
        )
        let updater = try process()
        _ = updater.launch()
        let results = [try await updater.check(), try await updater.check()]
        XCTAssertEqual(results, [.installed, .notEligible])
        XCTAssertEqual(try version(process().launch()), "1.1.0")
    }

    func testRollbackAndAppUpdatesWin() async throws {
        try serve(release(Self.files("1.1.0"), at: 200))
        var updater = try process()
        _ = updater.launch()
        _ = try await updater.check()
        updater = try process()
        _ = updater.launch()
        updater.confirm()
        try serve(release(embedded, at: 300))
        _ = try await updater.check()
        XCTAssertEqual(try version(process().launch()), "1.0.0")
        // An app update brings a bundle newer than every release.
        updater = try process(builtAt: 500)
        XCTAssertNil(updater.launch())
        let result = try await updater.check()
        XCTAssertEqual(result, .upToDate)
    }

    func testRollingBackStopsAReleaseThatHasNotRunYet() async throws {
        try serve(release(Self.files("1.1.0"), at: 200))
        let updater = try process()
        _ = updater.launch()
        _ = try await updater.check()
        try serve(release(embedded, at: 300))
        let result = try await updater.check()
        XCTAssertEqual(result, .upToDate)
        XCTAssertNil(try process().launch())
    }

    func testWaitingForDataIsNotAFailedLaunch() async throws {
        try serve(release(Self.files("1.1.0"), at: 200))
        var updater = try process()
        _ = updater.launch()
        _ = try await updater.check()
        for _ in 0...BundleUpdater.maxAttempts {
            updater = try process()
            XCTAssertEqual(try version(updater.launch()), "1.1.0")
            updater.setWaiting(true)
        }
        for _ in 0..<BundleUpdater.maxAttempts {
            updater = try process()
            XCTAssertEqual(try version(updater.launch()), "1.1.0")
            updater.setWaiting(true)
            updater.setWaiting(false)
        }
        XCTAssertNil(try process().launch())
    }

    func testRemovesAnInterruptedDownloadOnceItIsReplaced() async throws {
        let lost = Data("z".utf8)
        try serve(release(Self.files("1.1.0").merging(["assets/z.js": lost]) { $1 }, at: 200))
        server.files["files/\(BundleUpdater.sha256(lost))"] = nil
        let updater = try process()
        _ = updater.launch()
        await assertThrows(.http(404), updater)
        let staging = directory.appending(path: "staging").path
        try FileManager.default.createDirectory(atPath: staging + "/older", withIntermediateDirectories: true)
        try serve(release(Self.files("1.2.0"), at: 300))
        let result = try await updater.check()
        XCTAssertEqual(result, .installed)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: staging), [])
    }

    func testTheBundleInsideTheAppIsNotDownloadedAgain() async throws {
        try serve(release(embedded, at: 200))
        let updater = try process()
        _ = updater.launch()
        let result = try await updater.check()
        XCTAssertEqual(result, .upToDate)
        XCTAssertFalse(FileManager.default.fileExists(atPath: directory.appending(path: "bundles").path))
    }

    func testReadsWhatTheCliSigned() async throws {
        let fixture = Bundle(for: Self.self).url(forResource: "release", withExtension: nil)!
        let server = Server()
        for key in ["public-key.txt", "next-public-key.txt"] {
            let directory = directory.appending(path: key)
            let publicKey = try String(contentsOf: fixture.appending(path: key), encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
            let make = {
                try BundleUpdater(
                    directory: directory, publicKey: publicKey, shellVersion: "0.1.0",
                    embedded: fixture.appending(path: "embedded"), embeddedBuiltAt: 0
                ) { path in
                    server.requested.append(path)
                    return try Data(contentsOf: fixture.appending(path: path))
                }
            }
            // The script is only there as a delta, and the delta of the manifest is broken.
            let updater = try make()
            _ = updater.launch()
            let result = try await updater.check()
            XCTAssertEqual(result, .installed)
            let bundle = try XCTUnwrap(make().launch())
            XCTAssertEqual(try version(bundle), "1.1.0")
            XCTAssertTrue(try String(contentsOf: bundle.appending(path: "assets/app-BBBBBBBB.js"), encoding: .utf8).hasSuffix("run('更新')"))
        }
        XCTAssertEqual(server.requested.count { $0.hasPrefix("deltas/") }, 4)
        XCTAssertEqual(server.requested.count { $0.hasPrefix("files/") }, 2)
    }

    func testAnOlderFeedDoesNotBringBackAnOlderRelease() async throws {
        func update(to version: String, at: Double) async throws {
            try serve(release(Self.files(version), at: at))
            let result = try await process().check()
            XCTAssertEqual(result, .installed)
        }
        try await update(to: "1.1.0", at: 200)
        let proven = try process()
        _ = proven.launch()
        proven.confirm()
        try await update(to: "1.2.0", at: 300)
        // 1.2.0 is replaced before it ever runs.
        try await update(to: "1.3.0", at: 400)
        for _ in 0..<BundleUpdater.maxAttempts { XCTAssertEqual(try version(process().launch()), "1.3.0") }
        let after = try process()
        XCTAssertEqual(try version(after.launch()), "1.1.0")
        try serve(release(Self.files("1.2.0"), at: 300))
        let result = try await after.check()
        XCTAssertEqual(result, .upToDate)
        XCTAssertEqual(try version(process().launch()), "1.1.0")
        // A rollback is signed again with a new time.
        try await update(to: "1.2.0", at: 500)
        XCTAssertEqual(try version(process().launch()), "1.2.0")
    }

    func testDeltasJoinNewBytesAndCopies() throws {
        let base = Data("0123456789".utf8)
        // "ab", 5 bytes from 2, then 3 bytes from 1 (6 before the end of the last copy).
        let delta = Data([2, 97, 98, 5, 4, 0, 3, 11])
        XCTAssertEqual(try Delta.apply(delta, to: base, size: 10), Data("ab23456123".utf8))
        XCTAssertThrowsError(try Delta.apply(delta, to: base, size: 9))
        XCTAssertThrowsError(try Delta.apply(delta, to: base, size: 11))
        XCTAssertThrowsError(try Delta.apply(Data([0, 11, 0]), to: base, size: 11))
        for _ in 0..<5000 {
            let random = Data((0..<Int.random(in: 1..<40)).map { _ in UInt8.random(in: 0...255) })
            _ = try? Delta.apply(random, to: base, size: 20)
            _ = try? Delta.inflate(random, limit: 20)
        }
        XCTAssertEqual(try Delta.inflate(deflate(Data(count: 1000)), limit: 1000), Data(count: 1000))
        XCTAssertThrowsError(try Delta.inflate(deflate(Data(count: 1000)), limit: 999))
    }

    func testComparesVersions() {
        XCTAssertEqual(BundleUpdater.compareVersions("0.10.0", "0.9"), .orderedDescending)
        XCTAssertEqual(BundleUpdater.compareVersions("1.0", "1.0.0"), .orderedSame)
    }
}
