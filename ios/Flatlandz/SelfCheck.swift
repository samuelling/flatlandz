#if DEBUG
import SwiftUI
import WebKit

/// For the simulator runs (.github/workflows/ios.yml); not part of the app people get.
/// `-Tour YES`: goes through the steps in Documents/tour.json. Each runs a bit of script in the page, writes what came of it to
/// Documents/at.json, and waits for a file `go-<n>` before the next one, so that a picture can be taken in between.
/// `-Trace YES`: keeps the state of the flight in a label that the touch tests can read.
/// `-Query all`: opens the page with a query string.
enum SelfCheck {
    static let wanted = UserDefaults.standard.bool(forKey: "Tour"), traced = UserDefaults.standard.bool(forKey: "Trace")
    static let query = UserDefaults.standard.string(forKey: "Query")
    static let listen = """
    window.__log = []; for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { window.__log.push(k + ': ' + a.map(x => (x && x.stack) || String(x)).join(' ').slice(0, 1200)); o.apply(console, a); }; }
    addEventListener('error', e => window.__log.push('uncaught: ' + (e.message || (e.target && (e.target.src || e.target.href)) || e.type) + ' ' + (e.filename || '') + ':' + (e.lineno || '')), true);
    addEventListener('unhandledrejection', e => window.__log.push('promise: ' + String((e.reason && e.reason.stack) || e.reason).slice(0, 600)));
    """
    private static var begun = false

    static func begin(_ web: WKWebView) {
        guard wanted, !begun else { return }
        begun = true
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let steps = (try? JSONSerialization.jsonObject(with: Data(contentsOf: docs.appendingPathComponent("tour.json")))) as? [[String: Any]] ?? []
        Task { @MainActor in
            for (n, s) in steps.enumerated() {
                if let o = s["turn"] as? String { turn(web, o); try? await Task.sleep(nanoseconds: 1_800_000_000) }
                var came = ""
                let t = Date()
                do { came = String(describing: try await web.callAsyncJavaScript((s["js"] as? String) ?? "", arguments: [:], in: nil, contentWorld: .page) ?? "") } catch { came = "FAILED \(error)" }
                let took = -t.timeIntervalSinceNow
                try? await Task.sleep(nanoseconds: UInt64((s["wait"] as? Double ?? 0.4) * 1e9))
                let log = (try? await web.callAsyncJavaScript("const l = window.__log; window.__log = []; return l", arguments: [:], in: nil, contentWorld: .page)) as? [String] ?? []
                write(docs, ["n": n, "name": s["name"] ?? "", "came": came, "secs": took, "log": log])
                let go = docs.appendingPathComponent("go-\(n)").path
                for _ in 0 ..< 3000 where !FileManager.default.fileExists(atPath: go) { try? await Task.sleep(nanoseconds: 50_000_000) }
            }
            write(docs, ["n": -1, "name": "end"])
        }
    }

    private static func write(_ docs: URL, _ what: [String: Any]) {
        guard let d = try? JSONSerialization.data(withJSONObject: what) else { return }
        try? d.write(to: docs.appendingPathComponent("at.json"), options: .atomic)
    }

    @MainActor private static func turn(_ web: WKWebView, _ way: String) {
        guard let scene = web.window?.windowScene else { return }
        scene.requestGeometryUpdate(.iOS(interfaceOrientations: way == "side" ? .landscapeRight : .portrait)) { print("turn:", $0) }
    }
}

/// The state of the flight, written where a touch test can read it and nobody can see it.
struct StateLabel: View {
    @State private var text = "{}"
    private let beat = Timer.publish(every: 0.1, on: .main, in: .common).autoconnect()
    private let ask = """
    window.T ? JSON.stringify({ s: T.state, p: T.G.P.p, r: T.G.R, vd: T.G.vd, tide: T.G.tide, pull: T.G.pull, dash: T.G.P.dash, real: T.G.real, eye: T.G.eyeTarget, touch: T.input.touch, sound: T.sound.ctx ? T.sound.ctx.state : '', log: window.__log.length }) : '{}'
    """
    var body: some View {
        Text(text).font(.system(size: 3)).foregroundStyle(.gray.opacity(0.02)).lineLimit(1)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
            .allowsHitTesting(false).accessibilityIdentifier("state")
            .onReceive(beat) { _ in Game.shared.web?.evaluateJavaScript(ask) { r, _ in text = r as? String ?? "{}" } }
    }
}
#endif
