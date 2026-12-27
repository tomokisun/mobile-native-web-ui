import XCTest

/// Run before the real tests on a simulator that has just booted.
final class WarmUp: DemoTestCase {
    /// Goes on until the app answers as fast as it does later. After one round, the first real test has still failed because
    /// XCTest found the main thread busy for 30 seconds while it read the screen.
    func testWarmUp() {
        continueAfterFailure = true
        for _ in 1...5 {
            launch()
            let launched = Date()
            _ = element("トートバッグ 1").waitForExistence(timeout: 120)
            tap("トートバッグ 1")
            _ = bar("トートバッグ 1").waitForExistence(timeout: 60)
            let seconds = Date().timeIntervalSince(launched)
            print("measured: warm-up took \(Int(seconds)) s to open a screen")
            if seconds < 20 { return }
        }
    }
}
