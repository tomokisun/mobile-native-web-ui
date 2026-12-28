import notify
import XCTest

final class NativeFeatureTests: DemoTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func openNative() {
        launch()
        openLab("ネイティブ機能")
        expect(bar("ネイティブ機能"))
    }

    private func expectResult(_ value: String, file: StaticString = #filePath, line: UInt = #line) {
        expect(text(containing: value), file: file, line: line)
    }

    private func answerSystemAlert(_ labels: [String]) {
        let button = springboard.alerts.buttons.matching(NSPredicate(format: "label IN %@", labels)).firstMatch
        expect(button)
        button.tap()
    }

    func testNTV01_alertReturnsChosenButton() {
        openNative()
        tap("アラート")
        expect(app.alerts["確認"])
        app.alerts.buttons["続ける"].tap()
        expectResult("結果 ok")
    }

    func testNTV02_actionSheetReturnsChoiceAndCancel() {
        openNative()
        tap("アクションシート")
        let choice = app.buttons["選択肢B"].firstMatch
        expect(choice)
        choice.tap()
        expectResult("結果 b")
        tap("アクションシート")
        expect(choice)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap()
        let cancel = app.buttons["キャンセル"].firstMatch
        if cancel.exists { cancel.tap() }
        expectResult("結果 なし")
    }

    func testNTV03_menuReturnsChoice() {
        openNative()
        tap("メニュー")
        let choice = app.buttons["選択肢A"].firstMatch
        expect(choice)
        choice.tap()
        expectResult("結果 a")
    }

    func testNTV04_datePickerReturnsDate() {
        openNative()
        tap("日付ピッカー")
        let day = app.datePickers.buttons.matching(NSPredicate(format: "label CONTAINS '20'")).firstMatch
        expect(day)
        day.tap()
        let done = app.buttons.matching(NSPredicate(format: "label IN {'完了', 'Done', '決定'}")).firstMatch
        if done.exists { done.tap() }
        expectResult("2026-12-20")
    }

    func testNTV05_toastAppearsAndLeaves() {
        openNative()
        tap("トースト")
        let toast = app.staticTexts["保存しました"]
        expect(toast)
        expectGone(toast)
    }

    func testNTV06_shareSheetOpensAndReturns() {
        openNative()
        tap("共有")
        let sheet = app.otherElements["ActivityListView"]
        expect(sheet)
        // iOS 26 shows a popover here, which closes with a tap beside it.
        app.otherElements["PopoverDismissRegion"].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        expectGone(sheet)
        tap("触覚")
        expectResult("結果 完了")
    }

    func testNTV07_hapticsCompletes() {
        openNative()
        tap("触覚")
        expectResult("結果 完了")
    }

    func testNTV08_photoReachesWeb() {
        openNative()
        tap("写真")
        let photo = app.images.matching(NSPredicate(format: "identifier BEGINSWITH 'PXGGridLayout'")).firstMatch
        expect(photo)
        eventually("the photos are still moving") {
            let frame = photo.frame
            RunLoop.current.run(until: Date().addingTimeInterval(0.3))
            return photo.frame == frame
        }
        // The grid reports its cells as not hittable, so tap the place instead of the element.
        let place = photo.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        let frame = photo.frame
        place.tap()
        // The picker is a process of its own, so the app does not see a tap there that iOS cancelled. The picker then
        // stays open, and nothing has reached the page.
        if !photo.waitForNonExistence(timeout: 20), text(containing: "未実行").exists {
            print("measured: \(name) taps the photo again, first at \(frame), now at \(photo.frame)")
            place.tap()
        }
        expectResult("写真を受け取りました")
        expectGone(photo)
    }

    func testNTV09_locationAllowed() {
        launch()
        app.terminate()
        app.resetAuthorizationStatus(for: .location)
        openNative()
        tap("位置情報")
        answerSystemAlert(["アプリの使用中は許可", "Allow While Using App"])
        expectResult("位置を受け取りました")
    }

    func testNTV09_locationDenied() {
        launch()
        app.terminate()
        app.resetAuthorizationStatus(for: .location)
        openNative()
        tap("位置情報")
        answerSystemAlert(["許可しない", "Don’t Allow"])
        expectResult("エラー permission_denied")
    }

    func testNTV10_notificationPermission() {
        openNative()
        tap("通知の許可")
        // Asked only once per install; the answer is remembered afterwards.
        let allow = springboard.alerts.buttons.matching(NSPredicate(format: "label IN {'許可', 'Allow'}")).firstMatch
        if allow.waitForExistence(timeout: 40) { allow.tap() }
        expectResult("granted")
    }

    func testNTV11_authenticationSuccessAndCancel() {
        setFaceEnrolled(true)
        openNative()
        tap("生体認証")
        answerFirstUseOfFaceID()
        postBiometry(match: true)
        expectResult("結果 true")
        tap("生体認証")
        postBiometry(match: false)
        let cancel = springboard.buttons.matching(NSPredicate(format: "label IN {'キャンセル', 'Cancel'}")).firstMatch
        expect(cancel)
        cancel.tap()
        expectResult("結果 false")
    }

    private func answerFirstUseOfFaceID() {
        let allow = springboard.alerts.buttons.matching(NSPredicate(format: "label IN {'許可', 'Allow', 'OK'}")).firstMatch
        if allow.waitForExistence(timeout: 5) { allow.tap() }
    }

    private func setFaceEnrolled(_ enrolled: Bool) {
        var token: Int32 = 0
        let name = "com.apple.BiometricKit.enrollmentChanged"
        notify_register_check(name, &token)
        notify_set_state(token, enrolled ? 1 : 0)
        notify_post(name)
    }

    private func postBiometry(match: Bool) {
        RunLoop.current.run(until: Date().addingTimeInterval(2))
        notify_post("com.apple.BiometricKit_Sim.pearl.\(match ? "match" : "nomatch")")
    }
}

final class BridgeTests: DemoTestCase {
    func testBRG01_unknownMethodFailsInsteadOfHanging() {
        launch()
        openLab("ブリッジ")
        tap("存在しないメソッドを呼ぶ")
        expect(element("エラー not_found"))
    }

    func testBRG02_supportsAnswersByVersion() {
        launch()
        openLab("ブリッジ")
        expect(element("日付ピッカー あり"))
        expect(element("日付ピッカー v99 なし"))
        expect(element("未知の機能 なし"))
    }

    func testBRG03_foreignOriginCannotCallBridge() throws {
        let page = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "foreign-page", withExtension: "html"))
        let server = try NewsServer(text: String(contentsOf: page, encoding: .utf8), contentType: "text/html")
        defer { server.stop() }
        launch()
        openLab("ブリッジ")
        tap("外部ページを埋め込む")
        expect(element("外部ページを埋め込む 呼べない"))
    }
}
