// Flatlandz for iPhone: the web page at linglab.org/flatlandz, bundled whole and run in a full-screen web view. Its files (index.html, css/,
// js/, vendor/, assets/) are copied in at build time (the "Bundle the page" phase) and handed out by Files.swift. Nothing is fetched from
// anywhere, so it plays with no signal at all.
import SwiftUI

@main
struct FlatlandzApp: App {
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ZStack {
                Color("Paper").ignoresSafeArea()
                GameView().ignoresSafeArea()                      // the page itself keeps clear of the notch and the home bar
                #if DEBUG
                if SelfCheck.traced { StateLabel() }
                #endif
            }
            .preferredColorScheme(.light)
            .statusBarHidden(true)
            // The right thumb flicks upward all the time, often from the very bottom of the screen. The first swipe at an edge belongs to
            // the game; a second one straight after it goes to iOS. (Hiding the home bar as well would switch this off.)
            .defersSystemGestures(on: .all)
        }
        // Control Center, a call, the app switcher: the page only notices when it is gone altogether
        .onChange(of: phase) { _, now in if now != .active { Game.shared.pause() } }
    }
}
