import XCTest

final class AccessibilityTests: DemoTestCase {
    func testA11Y01_rolesAndNames() {
        launch()
        openItem("トートバッグ 1")
        expect(element("お気に入り", in: .button))
        expect(element("次の商品", in: .button))
        expect(element("メーカーのサイト", in: .link))
        expect(element("メモ", in: .textField))
        let heading = app.webViews.otherElements.matching(NSPredicate(format: "label == 'トートバッグ 1'")).firstMatch
        XCTAssertTrue(heading.exists || element("トートバッグ 1", in: .staticText).exists)
        openLab("UIキット")
        expect(element("通知", in: .switch))
    }

    func testA11Y02_focusMovesToTopOfNewScreen() {
        launch()
        openItem("トートバッグ 1")
        eventually("no screen-changed notification for the new screen") {
            guard let data = self.debug("last-announcement") else { return false }
            return String(decoding: data, as: UTF8.self).contains("/items/1")
        }
    }

    func testA11Y03_auditPasses() throws {
        launch()
        expect(element("トートバッグ 1"))
        try app.performAccessibilityAudit()
        openItem("トートバッグ 1")
        try app.performAccessibilityAudit()
        openLab("UIキット")
        expect(bar("UIキット"))
        try app.performAccessibilityAudit()
    }

    func testA11Y04_hiddenScreensAreNotInTree() {
        launch()
        openItem("トートバッグ 1")
        eventually("a covered or spare WebView is exposed") { self.app.webViews.count == 1 }
        XCTAssertFalse(element("ノート 2").exists)
    }

    func testKIT01_componentsWork() {
        launch()
        openLab("UIキット")
        let toggle = element("通知", in: .switch)
        expect(toggle)
        XCTAssertEqual(toggle.value as? String, "0")
        toggle.tap()
        eventually("switch did not turn on") { toggle.value as? String == "1" }
        tap("L")
        eventually("segment was not selected") { self.element("L").isSelected || self.element("L").value as? String == "1" }
        let search = element("果物を検索")
        search.tap()
        app.typeText("zzz")
        expect(element("見つかりません"))
    }

    func testKIT02_usesIOSStyle() throws {
        launch()
        openLab("UIキット")
        let toggle = element("通知", in: .switch)
        expect(toggle)
        // UISwitch proportions; Material switches are 52x32.
        XCTAssertGreaterThanOrEqual(toggle.frame.width / toggle.frame.height, 1.6)
        XCTAssertEqual(debug("platform").map { String(decoding: $0, as: UTF8.self) }, "ios")
    }
}
