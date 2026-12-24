import UIKit

/// Knocks for the hand that holds the phone, made with UIKit's own generators: they follow the System Haptics switch in Settings, and keep
/// quiet on a device that has no motor for them.
final class Hand {
    private let light = UIImpactFeedbackGenerator(style: .light), soft = UIImpactFeedbackGenerator(style: .soft)
    private let rigid = UIImpactFeedbackGenerator(style: .rigid), heavy = UIImpactFeedbackGenerator(style: .heavy)
    private let turn = UISelectionFeedbackGenerator(), word = UINotificationFeedbackGenerator()

    /// Each is [which, how hard (0 to 1), milliseconds from now].
    func knock(_ list: [[Any]]) {
        for k in list {
            guard let which = k.first as? String else { continue }
            let force = CGFloat((k.count > 1 ? k[1] as? Double : nil) ?? 1), wait = (k.count > 2 ? k[2] as? Double : nil) ?? 0
            if wait <= 0 { one(which, force) } else { DispatchQueue.main.asyncAfter(deadline: .now() + wait / 1000) { [weak self] in self?.one(which, force) } }
        }
    }

    private func one(_ which: String, _ force: CGFloat) {
        guard UIApplication.shared.applicationState == .active else { return }
        switch which {
        case "turn": turn.selectionChanged(); turn.prepare()
        case "good": word.notificationOccurred(.success)
        default:
            let g = which == "light" ? light : which == "soft" ? soft : which == "rigid" ? rigid : heavy
            g.impactOccurred(intensity: min(1, max(0, force))); g.prepare()
        }
    }
}
