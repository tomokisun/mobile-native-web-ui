import XCTest

final class StateTests: DemoTestCase {
    func testSTA01_storeReachesOtherLiveScreens() {
        launch()
        openTab("アカウント")
        expect(element("カート 0点"))
        openTab("商品")
        openItem("トートバッグ 1")
        tap("カートに入れる")
        openTab("アカウント")
        expect(element("カート 1点"))
    }

    func testSTA02_queryUpdateReachesList() {
        launch()
        openItem("トートバッグ 1")
        tap("お気に入り")
        goBack()
        expect(element("トートバッグ 1 お気に入り"))
    }

    func testSTA03_secureStorageSurvivesRelaunch() {
        launch()
        openTab("アカウント")
        expect(element("安全な保存 なし"))
        tap("安全な保存")
        expect(element("安全な保存 合言葉"))
        app.terminate()
        launch(reset: false)
        openTab("アカウント")
        expect(element("安全な保存 合言葉"))
    }

    func testSTA04_loginAndTokenAndLogout() {
        launch()
        openTab("アカウント")
        tap("アクセストークン")
        expect(element("アクセストークン 取得できません"))
        tap("ログイン")
        expect(element("ログイン中"))
        tap("アクセストークン")
        expect(element("アクセストークン 取得できました"))
        tap("ログアウト")
        expect(element("ログアウト中"))
    }

    func testLIF01_showAndHideFireOncePerTransition() {
        launch()
        openLab("ライフサイクル")
        expect(element("表示 1回"))
        expect(element("非表示 0回"))
        tap("次の画面へ")
        expect(bar("ブリッジ"))
        goBack()
        expect(element("表示 2回"))
        expect(element("非表示 1回"))
    }

    func testLIF02_backgroundAndForegroundReachWeb() {
        launch()
        openLab("ライフサイクル")
        expect(element("復帰 0回"))
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: Self.patience))
        app.activate()
        expect(element("背面 1回"))
        expect(element("復帰 1回"))
        tap("次の画面へ")
        expect(bar("ブリッジ"))
    }

    func testLIF03_returnsToSameScreenAfterProcessDeath() {
        launch()
        openItem("トートバッグ 1")
        let memo = element("メモ", in: .textField)
        focus(memo)
        app.typeText("keep")
        // On a simulator that stands still, the keys arrive long after they were sent.
        eventually("the text did not reach the page") { memo.value as? String == "keep" }
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: Self.patience))
        // The system saves the scene a moment after the app has left the screen.
        RunLoop.current.run(until: Date().addingTimeInterval(8))
        app.terminate()
        launch(reset: false)
        expect(bar("トートバッグ 1"))
        eventually("input was lost") { memo.exists && memo.value as? String == "keep" }
        goBack()
        expect(bar("商品"))
    }
}
