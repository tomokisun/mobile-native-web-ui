import XCTest

/// Run before the real tests on a simulator that has just booted.
final class WarmUp: DemoTestCase {
    func testWarmUp() {
        launch()
        _ = element("トートバッグ 1").waitForExistence(timeout: 120)
        tap("トートバッグ 1")
        _ = bar("トートバッグ 1").waitForExistence(timeout: 60)
    }
}
