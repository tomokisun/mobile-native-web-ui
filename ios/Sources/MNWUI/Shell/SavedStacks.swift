import Foundation

/// The stacks as they travel through `NSUserActivity` while the system has ended the app.
struct SavedStacks {
    struct Screen {
        let id: String
        let url: String
        let presentation: Presentation
        let openerID: String?
        let state: ScreenState?
    }

    static let activityType = "dev.mnwui.stacks"

    let tab: Int
    let stacks: [[Screen]]
    /// From the bottom one up. The first screen says whether it is a modal or a sheet.
    let modals: [[Screen]]

    init(tab: Int, stacks: [[Screen]], modals: [[Screen]]) {
        self.tab = tab
        self.stacks = stacks
        self.modals = modals
    }

    init?(activity: NSUserActivity?) {
        guard let activity, activity.activityType == Self.activityType, let data = activity.userInfo?["json"] as? Data,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let tab = json["tab"] as? Int, let stacks = json["stacks"] as? [[[String: Any]]] else { return nil }
        self.tab = tab
        self.stacks = stacks.map { $0.compactMap(Screen.init(json:)) }
        modals = (json["modals"] as? [[[String: Any]]] ?? []).map { $0.compactMap(Screen.init(json:)) }.filter { !$0.isEmpty }
    }

    var activity: NSUserActivity {
        let activity = NSUserActivity(activityType: Self.activityType)
        let json: [String: Any] = ["tab": tab, "stacks": stacks.map { $0.map(\.json) }, "modals": modals.map { $0.map(\.json) }]
        if let data = try? JSONSerialization.data(withJSONObject: json) { activity.addUserInfoEntries(from: ["json": data]) }
        return activity
    }
}

private extension SavedStacks.Screen {
    init?(json: [String: Any]) {
        guard let id = json["id"] as? String, let url = json["url"] as? String,
              let presentation = (json["presentation"] as? String).flatMap(Presentation.init(rawValue:)) else { return nil }
        self.init(
            id: id, url: url, presentation: presentation, openerID: json["opener"] as? String,
            state: (json["state"] as? [String: Any]).flatMap { try? ScreenState(json: $0) }
        )
    }

    var json: [String: Any] {
        var json: [String: Any] = ["id": id, "url": url, "presentation": presentation.rawValue]
        json["opener"] = openerID
        json["state"] = state?.json
        return json
    }
}
