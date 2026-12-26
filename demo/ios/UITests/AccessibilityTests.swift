import XCTest

final class AccessibilityTests: DemoTestCase {
    func testA11Y01_rolesAndNames() {
        launch()
        openItem("トートバッグ 1")
        // Buttons with a pressed state are switches to VoiceOver.
        expect(element("お気に入り", in: .switch))
        expect(element("次の商品", in: .button))
        expect(element("メーカーのサイト", in: .link))
        expect(element("メモ", in: .textField))
        let heading = app.webViews.otherElements.matching(NSPredicate(format: "label == 'トートバッグ 1'")).firstMatch
        XCTAssertTrue(heading.exists || element("トートバッグ 1", in: .staticText).exists)
        openLab("UIキット")
        expect(element("通知", in: .switch))
    }

    func testA11Y03_auditPasses() throws {
        launch()
        expect(element("トートバッグ 1"))
        try audit()
        openItem("トートバッグ 1")
        try audit()
        openLab("UIキット")
        expect(bar("UIキット"))
        try audit()
    }

    private func audit() throws {
        try app.performAccessibilityAudit { issue in
            print("=== audit issue: \(issue.compactDescription) \(issue.element?.debugDescription.prefix(300) ?? "no element")")
            return false
        }
    }

    func testA11Y04_hiddenScreensAreNotInTree() {
        // WebKit nests three web view elements for every page.
        let onePage = 3
        launch()
        openItem("トートバッグ 1")
        eventually("a covered or spare WebView is exposed") { self.app.webViews.count == onePage }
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
        focus(search)
        app.typeText("zzz")
        expect(element("見つかりません"))
    }

    func testKIT02_usesIOSStyle() throws {
        launch()
        openLab("UIキット")
        let toggle = element("通知", in: .switch)
        expect(toggle)
        // UISwitch is 51x31. The frame comes rounded to whole points, so the height may read 32.
        XCTAssertEqual(toggle.frame.width, 51, accuracy: 0.5)
        XCTAssertEqual(toggle.frame.height, 31, accuracy: 1)
    }
}
