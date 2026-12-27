import ObjectiveC
import XCTest

/// Experiment: a tap while a screen slides in, with slides ten times slower so that a tap can land in one,
/// and long presses on selectable text.
final class LostTapTests: DemoTestCase {
    private var selectionMenu: XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label IN {'コピー', 'Copy', '調べる', 'Look Up'}")).firstMatch
    }

    private func answer(_ command: String) -> String { debug(command).map { String(decoding: $0, as: UTF8.self) } ?? "no answer" }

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

    private func tapDuringSlowSlide(_ name: String, after delay: Double) {
        launch()
        openTab("ラボ")
        let row = element("ブリッジ")
        expect(row, timeout: 60)
        Thread.sleep(forTimeInterval: 1)
        debug("slow")
        row.tap()
        let opened = Date()
        let target = element("存在しないメソッドを呼ぶ")
        expect(target, timeout: 60)
        let seen = Date()
        let moving = (try? shellState().moving).map { "\($0)" } ?? "?"
        Thread.sleep(forTimeInterval: delay)
        target.tap()
        let tapped = Date()
        let isAnswered = element("エラー not_found").waitForExistence(timeout: 15)
        let clock = { (date: Date) in Int(date.timeIntervalSince(opened) * 1000) }
        print("measured: slide \(name) delay=\(delay) seen=\(clock(seen)) moving-then=\(moving) tapped=\(clock(tapped)) answered=\(isAnswered) window=\(answer("window-touches")) page=\(answer("touches"))")
    }

    func testTapsWhileAScreenSlidesIn() throws {
        continueAfterFailure = true
        for _ in 0..<5 { tapDuringSlowSlide("as-usual", after: 0) }
        for round in 0..<14 {
            launch()
            openLab("文字とジェスチャー")
            let body = text(containing: "選択できる本文です")
            body.press(forDuration: 1.2)
            let isFirst = selectionMenu.waitForExistence(timeout: 5)
            let selected = answer("selection")
            var isSecond = false
            if !isFirst {
                body.press(forDuration: 1.2)
                isSecond = selectionMenu.waitForExistence(timeout: 5)
            }
            print("measured: select \(round) menu-after-first=\(isFirst) menu-after-second=\(isFirst ? "-" : "\(isSecond)") selected=[\(selected)] then=[\(answer("selection"))] at=\(Date()) window=\(answer("window-touches")) page=\(answer("touches"))")
        }
        stopWaitingForIdle()
        for delay in [0, 0, 0.5, 0.5, 1, 1, 2, 2] { tapDuringSlowSlide("without-waiting", after: delay) }
    }
}
