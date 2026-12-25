import XCTest

/// Real fingers on a simulated iPhone. The page was written with emulated touches; this asks whether UIKit, the web view and the edges of
/// the screen let the same strokes through.
final class TouchTests: XCTestCase {
    private struct State: Decodable { var s: String; var p, r: [Double]; var vd, tide, pull, dash, real, eye: Double; var touch: Bool; var sound: String; var log: Int }
    private let app = XCUIApplication()

    private func now() -> State? { try? JSONDecoder().decode(State.self, from: Data(app.staticTexts["state"].firstMatch.label.utf8)) }
    private func at(_ x: Double, _ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
    @discardableResult private func until(_ secs: Double, _ what: String, _ test: (State) -> Bool) -> State? {
        let end = Date() + secs
        while Date() < end { if let s = now(), test(s) { return s }; usleep(80_000) }
        XCTFail("\(what): waited \(secs) s, and it is \(app.staticTexts["state"].firstMatch.label)"); return nil
    }
    private func picture(_ name: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }

    func testFingers() throws {
        continueAfterFailure = true
        app.launchArguments = ["-Trace", "YES", "-Query", "all"]          // every plate open
        app.launch()
        until(120, "the title page") { $0.s == "title" }

        // Plate IV: there you may turn the dimension yourself
        let plate = app.webViews.buttons["Plate IV, Hyperland"].firstMatch
        XCTAssertTrue(plate.waitForExistence(timeout: 20), "no button for plate IV")
        plate.tap()
        until(30, "a plate button starts the flight") { $0.s == "play" }
        until(10, "sound") { $0.sound == "running" }
        until(20, "the flight is moving") { $0.real > 1.5 }
        picture("flying")

        // the left thumb is a stick: held to the right, it flies the craft to the right of the picture
        let a = now()!
        at(0.25, 0.75).press(forDuration: 0.05, thenDragTo: at(0.45, 0.75), withVelocity: .default, thenHoldForDuration: 0.6)
        let b = until(3, "a thumb held to the right moves the craft right") { ($0.p[0] - a.p[0]) * a.r[0] + ($0.p[1] - a.p[1]) * a.r[1] > 1.5 }
        print("STICK right", a.p, a.r, "->", b?.p ?? [])
        XCTAssertTrue(now()?.touch == true, "the page does not know it is being touched")

        // the right thumb: a flick is one dimension
        let c = now()!
        at(0.8, 0.55).press(forDuration: 0.01, thenDragTo: at(0.8, 0.70), withVelocity: .fast, thenHoldForDuration: 0)
        let d = until(6, "a flick down lowers the dimension") { $0.vd < c.vd - 0.4 }
        print("FLICK down", c.vd, "->", d?.vd ?? -1, "pull", d?.pull ?? 0)
        picture("flicked down")

        // from the very bottom of the screen, where iOS would like to go home
        let e = now()!
        at(0.8, 0.985).press(forDuration: 0.01, thenDragTo: at(0.8, 0.80), withVelocity: .fast, thenHoldForDuration: 0)
        let f = until(6, "a flick up from the bottom edge raises it") { $0.vd > e.vd + 0.3 }
        print("FLICK up from the edge", e.vd, "->", f?.vd ?? -1, "app in front:", app.state == .runningForeground)
        XCTAssertEqual(app.state, .runningForeground, "a flick from the bottom edge left the game")

        // a tap rolls clear
        at(0.7, 0.6).tap()
        until(2, "a tap rolls") { $0.dash > 0 }

        // Pause, and going away pauses too
        app.webViews.buttons["Pause"].firstMatch.tap()
        until(4, "the pause button") { $0.s == "pause" }
        picture("paused")
        app.webViews.buttons["Resume"].firstMatch.tap()
        until(4, "resume") { $0.s == "play" }
        XCUIDevice.shared.press(.home); sleep(2); app.activate()
        until(10, "coming back finds it paused") { $0.s == "pause" }
        app.webViews.buttons["Resume"].firstMatch.tap()
        until(4, "resume after coming back") { $0.s == "play" }
        until(6, "sound after coming back") { $0.sound == "running" }
        let g = now()!
        until(6, "it flies on after coming back") { $0.real > g.real + 0.5 }
        XCTAssertEqual(now()?.log, 0, "the page logged errors")
        print("END", app.staticTexts["state"].firstMatch.label)
    }
}
