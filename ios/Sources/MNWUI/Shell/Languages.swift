import Foundation

/// Picks the language of the app. The rules match packages/bridge/src/locales.ts and all platforms
/// are tested against packages/bridge/fixtures/locales.json.
enum Languages {
    /// Old codes that systems still report, and codes that stand for the same language.
    private static let aliases = ["iw": "he", "in": "id", "ji": "yi", "tl": "fil", "nb": "no"]
    private static let rtlLanguages: Set = ["ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi"]
    private static let rtlScripts: Set = ["adlm", "arab", "hebr", "nkoo", "rohg", "syrc", "thaa"]
    private static let traditional: Set = ["TW", "HK", "MO"]

    private struct Tag {
        let language: String
        let script: String?
        let region: String?

        init(_ tag: String) {
            let all = tag.lowercased().split(whereSeparator: { $0 == "-" || $0 == "_" }).map(String.init)
            let first = all.first ?? ""
            language = Languages.aliases[first] ?? first
            // What follows a single letter is an extension.
            let parts = all.dropFirst().prefix { $0.count != 1 }
            region = parts.first { $0.count == 2 && $0.allSatisfy(\.isLetter) || $0.count == 3 && $0.allSatisfy(\.isNumber) }?.uppercased()
            script = parts.first { $0.count == 4 && $0.allSatisfy(\.isLetter) }
                ?? (language == "zh" ? (region.map(Languages.traditional.contains) == true ? "hant" : "hans") : nil)
        }
    }

    static func direction(of tag: String) -> TextDirection {
        let tag = Tag(tag)
        return (tag.script.map(rtlScripts.contains) ?? rtlLanguages.contains(tag.language)) ? .rtl : .ltr
    }

    /// Nil when the bundle does not declare its languages. `clock` is `h12` or `h23`.
    static func pick(_ locales: [String], preferred: [String], chosen: String?, clock: String?) -> ShellLanguage? {
        guard let first = locales.first else { return nil }
        let kept = chosen.flatMap { locales.contains($0) ? $0 : nil }
        let locale = kept ?? preferred.lazy.compactMap { bestMatch(locales, for: $0) }.first ?? first
        let own = Tag(locale)
        let tags = preferred.map(Tag.init)
        let region = tags.first { $0.language == own.language && $0.region != nil }?.region ?? tags.lazy.compactMap(\.region).first
        var format = locale
        if own.region == nil, let region { format += "-\(region)" }
        // Noon is 0 on a Japanese 12 hour clock.
        if let clock { format += "-u-hc-\(clock == "h12" && own.language == "ja" ? "h11" : clock)" }
        return ShellLanguage(locale: locale, direction: direction(of: locale), formatLocale: format, locales: locales, chosen: kept)
    }

    /// The one of `locales` that stands for `tag`, for example `zh-Hant` for `zh-TW`.
    static func bestMatch(_ locales: [String], for tag: String) -> String? {
        let wanted = Tag(tag)
        var best: (locale: String, rank: Int)?
        for locale in locales {
            let have = Tag(locale)
            guard have.language == wanted.language else { continue }
            let rank = (have.script == wanted.script ? 3 : 0) + (have.region == wanted.region ? 2 : have.region == nil ? 1 : 0)
            if best == nil || rank > best!.rank { best = (locale, rank) }
        }
        return best?.locale
    }

    // MARK: Device

    /// iOS keeps the language of an app under this key, and shows it in the app's settings.
    /// PrivacyInfo.xcprivacy only allows the app's own value here. The device's languages come from `Locale`.
    private static let key = "AppleLanguages"

    static func current(of manifest: Manifest) -> ShellLanguage? {
        let locales = manifest.locales?.map(\.tag) ?? []
        let own = Bundle.main.bundleIdentifier.flatMap { UserDefaults.standard.persistentDomain(forName: $0)?[key] as? [String] }
        let clock = switch Locale.current.hourCycle {
        case .zeroToEleven, .oneToTwelve: "h12"
        default: "h23"
        }
        return pick(
            locales, preferred: Locale.preferredLanguages,
            chosen: own?.first.flatMap { bestMatch(locales, for: $0) }, clock: clock
        )
    }

    static func choose(_ tag: String?, of manifest: Manifest) throws {
        guard let tag else { return UserDefaults.standard.removeObject(forKey: key) }
        guard manifest.locales?.contains(where: { $0.tag == tag }) == true else {
            throw BridgeError(code: "bad_params", message: "\(tag) is not in the manifest")
        }
        // The device's languages stay behind it, because its region comes from them.
        UserDefaults.standard.removeObject(forKey: key)
        UserDefaults.standard.set([tag] + Locale.preferredLanguages, forKey: key)
    }
}

extension Manifest {
    /// The manifest with its titles in the language `tag`.
    func translated(to tag: String?) -> Manifest {
        guard let strings = locales?.first(where: { $0.tag == tag })?.strings as? [String: String], !strings.isEmpty else { return self }
        let t = { (title: String) in strings[title] ?? title }
        var copy = self
        copy.tabs = tabs.map { tab in
            var tab = tab
            tab.title = t(tab.title)
            return tab
        }
        copy.routes = routes.map { route in
            var route = route
            route.options = route.options?.translated(t)
            return route
        }
        return copy
    }
}

private extension ScreenOptions {
    func translated(_ t: (String) -> String) -> ScreenOptions {
        var copy = self
        copy.title = title.map(t)
        copy.backTitle = backTitle.map(t)
        copy.leftButtons = leftButtons?.map { $0.translated(t) }
        copy.rightButtons = rightButtons?.map { $0.translated(t) }
        return copy
    }
}

private extension BarButton {
    func translated(_ t: (String) -> String) -> BarButton {
        var copy = self
        copy.title = title.map(t)
        copy.accessibilityLabel = accessibilityLabel.map(t)
        copy.menu = menu?.map { item in
            var item = item
            item.title = t(item.title)
            return item
        }
        return copy
    }
}
