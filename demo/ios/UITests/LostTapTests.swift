import ObjectiveC
import XCTest

/// Experiment: taps a row at many moments while its screen slides in, without XCUITest's wait for an idle app.
final class LostTapTests: DemoTestCase {
    private func stopWaitingForIdle() {
        guard let type = NSClassFromString("XCUIApplicationProcess") else { return print("measured: no XCUIApplicationProcess") }
        let short: @convention(block) (AnyObject, Bool) -> Void = { _, _ in }
        let long: @convention(block) (AnyObject, Bool, Bool) -> Void = { _, _, _ in }
        for (name, block) in [("waitForQuiescenceIncludingAnimationsIdle:", short as Any), ("waitForQuiescenceIncludingAnimationsIdle:isPreEvent:", long as Any)] {
            guard let method = class_getInstanceMethod(type, NSSelectorFromString(name)) else { continue }
            method_setImplementation(method, imp_implementationWithBlock(block))
            print("measured: no longer waits in \(name)")
        }
    }

    private func answer(_ command: String) -> String { debug(command).map { String(decoding: $0, as: UTF8.self) } ?? "no answer" }

    func testTapsWhileAScreenSlidesIn() throws {
        launch()
        openLab("ブリッジ")
        let target = element("存在しないメソッドを呼ぶ")
        expect(target)
        Thread.sleep(forTimeInterval: 2)
        let place = target.frame
        goBack()
        let row = element("ブリッジ")
        expect(row)
        Thread.sleep(forTimeInterval: 2)
        let link = row.frame
        func point(_ frame: CGRect) -> XCUICoordinate {
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: frame.midX, dy: frame.midY))
        }
        let (open, press) = (point(link), point(place))
        stopWaitingForIdle()
        var delays = Array(stride(from: 0.0, through: 0.9, by: 0.05))
        delays += delays + [2.5, 2.5, 2.5, 2.5, 2.5]
        for (round, delay) in delays.enumerated() {
            open.tap()
            let opened = Date()
            Thread.sleep(forTimeInterval: delay)
            let started = Date()
            press.tap()
            let ended = Date()
            Thread.sleep(forTimeInterval: 1.5)
            let clock = { (date: Date) in Int(date.timeIntervalSince(opened) * 1000) }
            print("measured: round \(round) delay=\(Int(delay * 1000)) tap=\(clock(started))-\(clock(ended)) url=\((try? shellState().url) ?? "?") status=\(answer("result")) page=\(answer("touches"))")
            if (try? shellState().depth) == 2 { goBack() }
            Thread.sleep(forTimeInterval: 1.5)
        }
    }
}
