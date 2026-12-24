import SwiftUI
import WebKit

struct GameView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView { Game.shared.view() }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

/// Tells the page when the notch and the home bar are somewhere else.
final class Web: WKWebView {
    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        evaluateJavaScript("dispatchEvent(new Event('resize'))", completionHandler: nil)
    }
}

/// The page in its web view, and what the page asks of the app (js/app.js): a knock in the hand, a safe place for your progress, a screen
/// that stays lit while you fly.
final class Game: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    static let shared = Game()

    private(set) var web: Web?
    private let hand = Hand()
    private var stops: [Date] = []

    func view() -> WKWebView {
        if let web { return web }
        let set = WKWebViewConfiguration()
        set.setURLSchemeHandler(Files(), forURLScheme: Files.scheme)
        set.allowsInlineMediaPlayback = true
        set.mediaTypesRequiringUserActionForPlayback = []
        set.preferences.isTextInteractionEnabled = false         // no magnifying glass, no selection under a resting thumb
        set.userContentController.add(self, name: "flatlandz")
        let v = Web(frame: UIScreen.main.bounds, configuration: set)
        v.isOpaque = false
        v.backgroundColor = UIColor(named: "Paper")
        v.scrollView.backgroundColor = v.backgroundColor
        v.scrollView.bounces = false
        v.scrollView.isScrollEnabled = false                     // the sheets inside the page scroll by themselves
        v.scrollView.scrollsToTop = false
        v.scrollView.contentInsetAdjustmentBehavior = .never     // the page reads the safe area itself
        v.allowsLinkPreview = false
        v.navigationDelegate = self
        #if DEBUG
        v.isInspectable = true
        #endif
        web = v
        load()
        return v
    }

    private func load(plainly: Bool = false) {
        guard let web else { return }
        let scripts = web.configuration.userContentController
        scripts.removeAllUserScripts()
        var first = "window.FLATLANDZ = \(greeting());"
        #if DEBUG
        first += SelfCheck.listen
        #endif
        scripts.addUserScript(WKUserScript(source: first, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        var c = URLComponents(url: Files.home, resolvingAgainstBaseURL: false)!
        c.query = plainly ? "q=0" : nil
        #if DEBUG
        c.query = c.query ?? SelfCheck.query
        #endif
        web.load(URLRequest(url: c.url!))
    }

    /// What the page is told before it starts.
    private func greeting() -> String {
        let info = Bundle.main.infoDictionary ?? [:]
        let version = "\(info["CFBundleShortVersionString"] ?? "?") (\(info["CFBundleVersion"] ?? "?"))"
        var hello: [String: Any] = ["version": version, "test": isTest]
        if let text = UserDefaults.standard.string(forKey: "progress"), let saved = try? JSONSerialization.jsonObject(with: Data(text.utf8)) { hello["saved"] = saved }
        guard let data = try? JSONSerialization.data(withJSONObject: hello) else { return "{}" }
        return String(decoding: data, as: UTF8.self)
    }

    /// From TestFlight or from Xcode, not from the App Store.
    private var isTest: Bool {
        #if DEBUG
        return true
        #else
        return Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
        #endif
    }

    func pause() { web?.evaluateJavaScript("window.T && T.state === 'play' && T.pause(true)", completionHandler: nil) }

    // MARK: what the page asks

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let m = message.body as? [String: Any], let what = m["t"] as? String else { return }
        switch what {
        case "feel": hand.knock(m["k"] as? [[Any]] ?? [])
        case "keep": if let v = m["v"] as? String, v.utf8.count < 20_000 { UserDefaults.standard.set(v, forKey: "progress") }
        case "awake": UIApplication.shared.isIdleTimerDisabled = m["on"] as? Bool ?? false
        case "ready":
            #if DEBUG
            if let web { SelfCheck.begin(web) }
            #endif
        default: break
        }
    }

    /// iOS stops the page when it runs out of memory. It starts again, and after that with its lightest painting.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        UIApplication.shared.isIdleTimerDisabled = false
        stops = stops.filter { $0.timeIntervalSinceNow > -120 } + [Date()]
        load(plainly: stops.count > 1)
    }
}
