import ObjectiveC
import XCTest

/// Experiment: two taps in one synthesized event, so that the second lands at an exact moment of the slide.
/// XCUITest itself needs about a second to start a tap, by when the slide is over.
final class LostTapTests: DemoTestCase {
    private typealias StartTouch = @convention(c) (AnyObject, Selector, CGPoint, Double) -> Unmanaged<AnyObject>
    private typealias LiftTouch = @convention(c) (AnyObject, Selector, Double) -> Void
    private typealias StartRecord = @convention(c) (AnyObject, Selector, NSString, Int) -> Unmanaged<AnyObject>
    private typealias AddPath = @convention(c) (AnyObject, Selector, AnyObject) -> Void
    private typealias Synthesize = @convention(c) (AnyObject, Selector, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool

    private typealias SynthesizeLater = @convention(c) (AnyObject, Selector, AnyObject, @escaping @convention(block) (Bool, NSError?) -> Void) -> Void

    /// What this Xcode offers, in case a private method has another name.
    private func printMethods(_ name: String) {
        guard let type = NSClassFromString(name) else { return print("measured: no \(name)") }
        var count: UInt32 = 0
        guard let list = class_copyMethodList(type, &count) else { return }
        defer { free(list) }
        print("measured: \(name) has \((0..<Int(count)).map { NSStringFromSelector(method_getName(list[$0])) }.joined(separator: " "))")
    }

    private func method<T>(_ type: AnyClass, _ name: String, as _: T.Type) throws -> (T, Selector) {
        let selector = NSSelectorFromString(name)
        guard let found = class_getInstanceMethod(type, selector) else { throw Missing(name: name) }
        return (unsafeBitCast(method_getImplementation(found), to: T.self), selector)
    }

    private func allocated(_ type: AnyClass) throws -> AnyObject {
        try XCTUnwrap((type as AnyObject).perform(NSSelectorFromString("alloc"))).takeUnretainedValue()
    }

    private func tapInOneGo(_ taps: [(point: CGPoint, at: Double)]) throws {
        let pathType: AnyClass = try XCTUnwrap(NSClassFromString("XCPointerEventPath"))
        let recordType: AnyClass = try XCTUnwrap(NSClassFromString("XCSynthesizedEventRecord"))
        let (startRecord, startRecordName) = try method(recordType, "initWithName:interfaceOrientation:", as: StartRecord.self)
        let (addPath, addPathName) = try method(recordType, "addPointerEventPath:", as: AddPath.self)
        let (startTouch, startTouchName) = try method(pathType, "initForTouchAtPoint:offset:", as: StartTouch.self)
        let (liftTouch, liftTouchName) = try method(pathType, "liftUpAtOffset:", as: LiftTouch.self)
        let record = startRecord(try allocated(recordType), startRecordName, "two taps", 1).takeRetainedValue()
        for tap in taps {
            let path = startTouch(try allocated(pathType), startTouchName, tap.point, tap.at).takeRetainedValue()
            liftTouch(path, liftTouchName, tap.at + 0.06)
            addPath(record, addPathName, path)
        }
        if let (synthesize, name) = try? method(recordType, "synthesizeWithError:", as: Synthesize.self) {
            var error: NSError?
            let isDone = synthesize(record, name, &error)
            return XCTAssertTrue(isDone, "\(String(describing: error))")
        }
        let synthesizer = try XCTUnwrap((XCUIDevice.shared as AnyObject).perform(NSSelectorFromString("eventSynthesizer"))).takeUnretainedValue()
        let (synthesize, name) = try method(type(of: synthesizer), "synthesizeEvent:completion:", as: SynthesizeLater.self)
        let done = expectation(description: "the taps are done")
        synthesize(synthesizer, name, record) { _, error in
            if let error { print("measured: \(error)") }
            done.fulfill()
        }
        wait(for: [done], timeout: 30)
    }

    private func answer(_ command: String) -> String { debug(command).map { String(decoding: $0, as: UTF8.self) } ?? "no answer" }

    func testTapsWhileAScreenSlidesIn() throws {
        continueAfterFailure = false
        for name in ["XCPointerEventPath", "XCSynthesizedEventRecord"] { printMethods(name) }
        // As BRG01 does it, on a simulator that has just booted.
        for round in 0..<8 {
            launch()
            openLab("ブリッジ")
            let target = element("存在しないメソッドを呼ぶ")
            let began = Date()
            expect(target, timeout: 180)
            let seen = Date()
            target.tap()
            let tapped = Date()
            let isAnswered = element("エラー not_found").waitForExistence(timeout: 180)
            let clock = { (date: Date) in Int(date.timeIntervalSince(began) * 1000) }
            print("measured: flow \(round) seen=\(clock(seen)) tapped=\(clock(tapped)) answered=\(isAnswered ? "\(clock(Date()))" : "never") at=\(Date()) window=\(answer("window-touches")) page=\(answer("touches"))")
        }
        launch()
        openLab("ブリッジ")
        let target = element("存在しないメソッドを呼ぶ")
        expect(target, timeout: 180)
        Thread.sleep(forTimeInterval: 2)
        let press = CGPoint(x: target.frame.midX, y: target.frame.midY)
        goBack()
        let row = element("ブリッジ")
        expect(row, timeout: 60)
        Thread.sleep(forTimeInterval: 2)
        let open = CGPoint(x: row.frame.midX, y: row.frame.midY)
        // The second pass keeps every core busy, as on a slow machine.
        for (load, delays) in [(0, stride(from: 0.15, through: 1.35, by: 0.05)), (ProcessInfo.processInfo.activeProcessorCount * 2, stride(from: 0.2, through: 2.6, by: 0.1))] {
            let isBusy = Flag()
            for _ in 0..<load { Thread.detachNewThread { while isBusy.value {} } }
            defer { isBusy.value = false }
            for delay in delays {
                _ = answer("window-touches")
                try tapInOneGo([(open, 0), (press, delay)])
                Thread.sleep(forTimeInterval: 2)
                let state = try? shellState()
                print("measured: load=\(load) delay=\(Int((delay * 1000).rounded())) url=\(state?.url ?? "?") status=\(answer("result")) window=\(answer("window-touches")) page=\(answer("touches"))")
                if (state?.depth ?? 1) > 1 { goBack() }
                Thread.sleep(forTimeInterval: 1)
            }
        }
    }
}

private struct Missing: Error { let name: String }

private final class Flag: @unchecked Sendable {
    private let lock = NSLock()
    private var isOn = true
    var value: Bool {
        get { lock.withLock { isOn } }
        set { lock.withLock { isOn = newValue } }
    }
}
