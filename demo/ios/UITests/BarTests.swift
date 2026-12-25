import XCTest

final class BarTests: DemoTestCase {
    func testBAR01_titleComesFromManifestThenFromScreen() {
        launch()
        openLab("ナビバー")
        expect(bar("ナビバー"))
        app.navigationBars.buttons["追加"].tap()
        expect(bar("1回"))
    }

    func testBAR02_buttonsReachWebAndCanBeDisabledOrRemoved() {
        launch()
        openLab("ナビバー")
        let add = app.navigationBars.buttons["追加"]
        expect(add)
        add.tap()
        expect(bar("1回"))
        element("ボタンを無効にする", in: .switch).tap()
        eventually("button is still enabled") { !add.isEnabled }
        element("ボタンを消す", in: .switch).tap()
        expectGone(add)
    }

    func testBAR03_largeTitleCollapsesAndExpands() {
        launch()
        let navigationBar = bar("商品")
        expect(navigationBar)
        expect(element("トートバッグ 1"))
        let expanded = navigationBar.frame.height
        app.swipeUp()
        eventually("large title did not collapse") { navigationBar.frame.height < expanded - 20 }
        app.swipeDown()
        app.swipeDown()
        eventually("large title did not expand again") { abs(navigationBar.frame.height - expanded) < 2 }
    }

    func testBAR04_contentIsNotHiddenByBars() {
        launch()
        let first = element("トートバッグ 1")
        expect(first)
        XCTAssertGreaterThanOrEqual(first.frame.minY, bar("商品").frame.maxY - 1)
        let last = element("マグカップ 100")
        for _ in 0..<25 where !last.isHittable { app.swipeUp(velocity: .fast) }
        eventually("last row is under the tab bar") { last.frame.maxY <= self.app.tabBars.firstMatch.frame.minY + 1 }
    }

    func testBAR05_statusBarTapScrollsToTop() {
        launch()
        let first = element("トートバッグ 1")
        expect(first)
        app.swipeUp()
        app.swipeUp()
        XCTAssertFalse(first.isHittable)
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 60, dy: 20)).tap()
        eventually("did not scroll to top") { first.isHittable }
    }

    func testBAR06_pullToRefreshIsNativeAndEnds() {
        launch()
        let first = element("トートバッグ 1")
        expect(first)
        first.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)))
        expect(element("更新 1回"))
        eventually("refresh indicator did not end") { !self.app.activityIndicators.firstMatch.exists }
    }
}
