import AppIntents
import SwiftUI
import UIKit
import WidgetKit

// The MyAlárinà widget (ADR 0035). Discreet by design: it shows counts, never a member's name,
// photo or anything about a match, because a home or lock screen is seen by others (§6.12).

private let appGroup = "group.ng.alarina.app"

// MARK: - Data the app shares (src/lib/widget.ios.ts writes it as JSON under "snapshot")

struct Snapshot: Codable {
    var signedIn: Bool
    /// People waiting in Discover.
    var fresh: Int
    /// Chats with something unread.
    var unread: Int
    /// "Be open" is on (ADR 0034).
    var open: Bool
    /// People waiting on your answer (a count, never who).
    var waiting: Int?
    /// Newcomers among the people in your Discover.
    var newInCircles: Int?
    /// Interested left today.
    var interestsLeft: Int?
    /// Days in a row you opened the word for the day.
    var streak: Int?
    /// When your soonest pass ends (ISO 8601), for a live countdown.
    var passEndsAt: String?
    /// The newest liker's picture, blurred on our server (base64 JPEG). Never a face or a name.
    var teaser: String?

    var total: Int { fresh + unread }
    var waitingCount: Int { waiting ?? 0 }
    var passEnd: Date? {
        guard let raw = passEndsAt else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let d = f.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
        guard let end = d, end > .now else { return nil }
        return end
    }

    static let signedOut = Snapshot(signedIn: false, fresh: 0, unread: 0, open: false)
    static let preview = Snapshot(signedIn: true, fresh: 4, unread: 2, open: true, waiting: 3, newInCircles: 2, interestsLeft: 7, streak: 5, passEndsAt: nil, teaser: nil)

    static func load() -> Snapshot {
        guard
            let raw = UserDefaults(suiteName: appGroup)?.string(forKey: "snapshot"),
            let data = raw.data(using: .utf8),
            let snapshot = try? JSONDecoder().decode(Snapshot.self, from: data)
        else { return .signedOut }
        return snapshot
    }
}

// MARK: - What the widget shows (owner, 2026-12-22): touch and hold › Edit Widget › Show.

enum WidgetShows: String, AppEnum {
    case dashboard
    case word
    case both

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Show"
    static let caseDisplayRepresentations: [WidgetShows: DisplayRepresentation] = [
        .dashboard: "Dashboard",
        .word: "Word for the day",
        .both: "Automatic (the word in the morning)",
    ]
}

struct AlarinaWidgetIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "MyAl\u{E1}rin\u{E0}"
    static let description = IntentDescription("Choose what the widget shows.")

    // Automatic by default: nobody has to set anything for the widget to change with the day.
    @Parameter(title: "Show", default: .both)
    var shows: WidgetShows
}

struct AlarinaEntry: TimelineEntry {
    var date: Date
    var snapshot: Snapshot
    /// The word for the day, when this entry shows it.
    var word: String? = nil
    var wordTheme: String? = nil
    var showWord = false
}

/// Automatic: the word from 5 am until noon, the dashboard the rest of the day.
private func isWordTime(_ date: Date) -> Bool {
    (5..<12).contains(Calendar.current.component(.hour, from: date))
}

struct AlarinaProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> AlarinaEntry {
        AlarinaEntry(date: .now, snapshot: .preview)
    }

    func snapshot(for configuration: AlarinaWidgetIntent, in context: Context) async -> AlarinaEntry {
        let snapshot = context.isPreview ? Snapshot.preview : Snapshot.load()
        return entry(at: .now, snapshot: snapshot, shows: configuration.shows, words: loadWords(), preview: context.isPreview)
    }

    func timeline(for configuration: AlarinaWidgetIntent, in context: Context) async -> Timeline<AlarinaEntry> {
        // One entry an hour for the next day: keeps the greeting right, and "Both" switches between
        // the word and the dashboard on the hour. The app reloads the widget whenever it learns
        // something new.
        let snapshot = Snapshot.load()
        let words = loadWords()
        let calendar = Calendar.current
        let hour = calendar.dateInterval(of: .hour, for: .now)?.start ?? .now
        let entries = (0..<24).map { i -> AlarinaEntry in
            let date = i == 0 ? Date.now : (calendar.date(byAdding: .hour, value: i, to: hour) ?? .now)
            return entry(at: date, snapshot: snapshot, shows: configuration.shows, words: words, preview: false)
        }
        return Timeline(entries: entries, policy: .atEnd)
    }

    private func entry(at date: Date, snapshot: Snapshot, shows: WidgetShows, words: [WordItem], preview: Bool) -> AlarinaEntry {
        let showWord = shows == .word || (shows == .both && isWordTime(date))
        let item = preview ? WordItem(text: sampleWord, theme: "LOVED") : word(for: date, in: words)
        return AlarinaEntry(date: date, snapshot: snapshot, word: item?.text, wordTheme: item?.theme, showWord: showWord)
    }
}

// MARK: - Pieces

private let discoverURL = URL(string: "alarina://discover")!
private let chatsURL = URL(string: "alarina://chats")!
private let signInURL = URL(string: "alarina://sign-in")!
/// Days since 1 January 1970 on this phone's clock: the same count the app uses, so a tap opens
/// exactly the word the widget shows.
private func wordDay(_ date: Date) -> Int {
    let local = date.timeIntervalSince1970 + Double(TimeZone.current.secondsFromGMT(for: date))
    return Int((local / 86_400).rounded(.down))
}

private func wordURL(_ date: Date) -> URL {
    URL(string: "alarina://word?d=\(wordDay(date))")!
}

private func shareWordURL(_ date: Date) -> URL {
    URL(string: "alarina://word?share=1&d=\(wordDay(date))")!
}

private func greeting(_ date: Date) -> String {
    switch Calendar.current.component(.hour, from: date) {
    case 5..<12: return "Good morning"
    case 12..<17: return "Good afternoon"
    default: return "Good evening"
    }
}

// MARK: - Look: flat and crisp. White (or near-black in dark mode) with coral accents, the way
// Apple's own widgets look; no gradients or glows. The one picture is the blurred teaser.

private let coral = Color("coralDeep")
private let ink = Color("ink")
private let ink2 = Color("ink2")
private let tileFill = Color("tile")

/// One of our own icons (the app's Material Symbols, filled), tinted like text. The PNGs live in
/// targets/widget/icons and are added to the widget's assets in expo-target.config.js.
private struct Glyph: View {
    let name: String
    var size: CGFloat = 14
    init(_ name: String, size: CGFloat = 14) {
        self.name = name
        self.size = size
    }
    var body: some View {
        Image("ic-\(name)")
            .renderingMode(.template)
            .resizable()
            .interpolation(.high)
            .scaledToFit()
            .frame(width: size, height: size)
    }
}

/// The brand tile: a white heart on flat coral (used by the Word widget on coral too).
private struct BrandMark: View {
    var size: CGFloat = 30
    var onCoral = false
    var body: some View {
        Glyph("heart", size: size * 0.56)
            .foregroundStyle(onCoral ? coral : .white)
            .frame(width: size, height: size)
            .background(onCoral ? Color.white : coral, in: RoundedRectangle(cornerRadius: size * 0.3, style: .continuous))
    }
}

/// The Word widget's background: flat coral.
private struct CoralBackground: View {
    var body: some View { coral }
}

/// A small pill: the green "Open" dot or the streak flame.
private struct Chip: View {
    let text: String
    var icon: String? = nil
    var dot = false
    var body: some View {
        HStack(spacing: 4) {
            if dot { Circle().fill(Color(red: 0.2, green: 0.78, blue: 0.35)).frame(width: 6, height: 6) }
            if let icon { Glyph(icon, size: 12).foregroundStyle(coral) }
            Text(text).font(.system(size: 11, weight: .semibold, design: .rounded)).foregroundStyle(ink)
        }
        .padding(.horizontal, 8)
        .frame(height: 22)
        .background(tileFill, in: Capsule())
    }
}

/// The newest liker's picture, already made unrecognisable on our server (ADR 0073), smoothly
/// enlarged. Without one: flat coral.
private struct TeaserPicture: View {
    let snapshot: Snapshot
    var body: some View {
        if let raw = snapshot.teaser, let data = Data(base64Encoded: raw), let image = UIImage(data: data) {
            // Anchored to the top, where a face usually is, so wide cards don't cut the person off.
            Color.clear
                .overlay(alignment: .top) {
                    Image(uiImage: image)
                        .resizable()
                        .interpolation(.high)
                        .scaledToFill()
                }
                .clipped()
                .overlay(LinearGradient(colors: [.black.opacity(0.3), .black.opacity(0), .black.opacity(0.6)], startPoint: .top, endPoint: .bottom))
        } else {
            coral
        }
    }
}

private func likeLine(_ n: Int) -> String { n == 1 ? "person likes you" : "people like you" }

/// A frosted-glass pill over the photo (the same glass as the word widget).
private struct GlassPill<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        HStack(spacing: 5) { content }
            .font(.system(size: 11, weight: .semibold, design: .rounded))
            .padding(.horizontal, 9)
            .frame(height: 24)
            .background { GlassFill() }
    }
}

/// The photo, edge to edge, with the headline: a big number and "people like you" in italic
/// serif, glass pills on top and a glass "Say hello" button. Counts only, never who.
private struct Hero: View {
    let snapshot: Snapshot
    let date: Date
    var big: CGFloat = 52
    /// Large only: greeting, streak and Open across the top, and the Say hello button.
    var full = false
    var pill: String? = nil

    var body: some View {
        let n = snapshot.waitingCount
        ZStack(alignment: .bottomLeading) {
            TeaserPicture(snapshot: snapshot)
            HStack(alignment: .bottom, spacing: 10) {
                VStack(alignment: .leading, spacing: 0) {
                    Text("\(n > 0 ? n : snapshot.fresh)")
                        .font(.system(size: big, weight: .bold, design: .rounded))
                        .tracking(-1.5)
                        .contentTransition(.numericText())
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    Text(n > 0 ? likeLine(n) : "new in Discover")
                        .font(.system(size: big * 0.34, weight: .medium, design: .serif))
                        .italic()
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                if full {
                    Spacer(minLength: 0)
                    HStack(spacing: 6) {
                        Text(n > 0 ? "Say hello" : "Take a look").font(.system(size: 13, weight: .semibold, design: .rounded))
                        Glyph("arrow", size: 14)
                    }
                    .padding(.horizontal, 13)
                    .frame(height: 34)
                    .background { GlassFill() }
                }
            }
            .padding(full ? 16 : 14)
        }
        .overlay(alignment: .top) {
            HStack(spacing: 6) {
                if full {
                    GlassPill {
                        Glyph("heart", size: 12)
                        Text(greeting(date))
                    }
                    Spacer(minLength: 0)
                    if (snapshot.streak ?? 0) > 1 {
                        GlassPill {
                            Glyph("flame", size: 12)
                            Text("\(snapshot.streak ?? 0)")
                        }
                    }
                    if snapshot.open {
                        GlassPill {
                            Circle().fill(Color(red: 0.2, green: 0.78, blue: 0.35)).frame(width: 6, height: 6)
                            Text("Open")
                        }
                    }
                } else {
                    GlassPill {
                        Glyph("heart", size: 12)
                        Text(pill ?? "For you")
                    }
                    Spacer(minLength: 0)
                }
            }
            .padding(full ? 14 : 12)
        }
        .foregroundStyle(.white)
        .shadow(color: .black.opacity(0.25), radius: 6, y: 1)
    }
}

/// One count in the large widget's strip: an outline icon, the number, its name. No box: the
/// columns are split by hairlines, so the row reads as one clean line.
private struct StatColumn: View {
    let icon: String
    let label: String
    let url: URL
    var value: Int? = nil
    var until: Date? = nil
    var body: some View {
        Link(destination: url) {
            VStack(alignment: .leading, spacing: 3) {
                Glyph(icon, size: 16).foregroundStyle(coral)
                Group {
                    if let until {
                        Text(timerInterval: Date.now...until, countsDown: true).monospacedDigit()
                    } else {
                        Text("\(value ?? 0)").contentTransition(.numericText())
                    }
                }
                .font(.system(size: 20, weight: .bold, design: .rounded))
                .foregroundStyle(ink)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                Text(label)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(ink2)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// A thin divider in the widget's own grey.
private struct Hairline: View {
    var vertical = false
    var body: some View {
        Rectangle()
            .fill(tileFill)
            .frame(width: vertical ? 1 : nil, height: vertical ? nil : 1)
    }
}

/// A row in the medium widget's list: outline icon and name on the left, the number on the right.
private struct StatRow: View {
    let icon: String
    let value: Int
    let label: String
    let url: URL
    var body: some View {
        Link(destination: url) {
            HStack(spacing: 9) {
                Glyph(icon, size: 16).foregroundStyle(coral)
                Text(label).font(.system(size: 13, weight: .medium)).foregroundStyle(ink).lineLimit(1)
                Spacer(minLength: 4)
                Text("\(value)")
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .foregroundStyle(value > 0 ? ink : ink2)
                    .contentTransition(.numericText())
                Glyph("chevron", size: 10).foregroundStyle(ink2)
            }
            .frame(maxHeight: .infinity)
        }
    }
}

/// A button on the widget (a Link: the whole capsule opens the app there).
private struct WidgetButton: View {
    let title: String
    let icon: String
    let url: URL
    var filled = false
    var body: some View {
        Link(destination: url) {
            HStack(spacing: 6) {
                Glyph(icon, size: 15)
                Text(title).font(.system(size: 13, weight: .semibold, design: .rounded)).lineLimit(1)
            }
            .foregroundStyle(filled ? Color.white : coral)
            .frame(maxWidth: .infinity)
            .frame(height: 36)
            .background(filled ? coral : tileFill, in: Capsule())
        }
    }
}

/// Signed out: the brand line and one way in.
private struct SignedOut: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Love finds you").font(.system(size: 18, weight: .bold, design: .rounded)).foregroundStyle(ink)
            Text("through your people").font(.system(size: 12, weight: .medium)).foregroundStyle(ink2)
        }
    }
}

// MARK: - Families

private struct SmallView: View {
    let entry: AlarinaEntry
    var body: some View {
        let s = entry.snapshot
        Group {
            if !s.signedIn {
                VStack(alignment: .leading) {
                    BrandMark(size: 28)
                    Spacer(minLength: 0)
                    SignedOut()
                }
                .padding(16)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            } else {
                Hero(snapshot: s, date: entry.date, big: 44, pill: "Likes")
            }
        }
        .widgetURL(s.signedIn ? discoverURL : signInURL)
    }
}

private struct MediumView: View {
    let entry: AlarinaEntry
    var body: some View {
        let s = entry.snapshot
        HStack(spacing: 0) {
            if s.signedIn {
                Hero(snapshot: s, date: entry.date, big: 40, pill: "Likes")
                    .frame(width: 150)
            }
            VStack(alignment: .leading, spacing: 0) {
                Text(greeting(entry.date))
                    .font(.system(size: 15, weight: .medium, design: .serif))
                    .italic()
                    .foregroundStyle(ink)
                    .lineLimit(1)
                Spacer(minLength: 4)
                if s.signedIn {
                    VStack(spacing: 0) {
                        StatRow(icon: "sparkles", value: s.fresh, label: "In Discover", url: discoverURL)
                        Hairline()
                        StatRow(icon: "groupadd", value: s.newInCircles ?? 0, label: "New in circles", url: discoverURL)
                        Hairline()
                        StatRow(icon: "chat", value: s.unread, label: "Unread chats", url: chatsURL)
                    }
                } else {
                    SignedOut()
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .widgetURL(s.signedIn ? discoverURL : signInURL)
    }
}

/// The large dashboard: the photo edge to edge with the headline, then four live counts and two
/// buttons on the plain background. Counts only.
private struct LargeView: View {
    let entry: AlarinaEntry
    var body: some View {
        let s = entry.snapshot
        if !s.signedIn {
            VStack(alignment: .leading, spacing: 12) {
                BrandMark(size: 28)
                Spacer(minLength: 0)
                SignedOut()
                Spacer(minLength: 0)
                WidgetButton(title: "Sign in", icon: "arrow", url: signInURL, filled: true)
            }
            .padding(16)
            .widgetURL(signInURL)
        } else {
            VStack(spacing: 0) {
                Link(destination: discoverURL) {
                    Hero(snapshot: s, date: entry.date, big: 56, full: true)
                }
                .frame(maxHeight: .infinity)
                VStack(spacing: 12) {
                    HStack(spacing: 12) {
                        StatColumn(icon: "sparkles", label: "Discover", url: discoverURL, value: s.fresh)
                        Hairline(vertical: true)
                        StatColumn(icon: "groupadd", label: "New", url: discoverURL, value: s.newInCircles ?? 0)
                        Hairline(vertical: true)
                        StatColumn(icon: "chat", label: "Unread", url: chatsURL, value: s.unread)
                        Hairline(vertical: true)
                        if let end = s.passEnd {
                            StatColumn(icon: "hourglass", label: "Pass ends", url: discoverURL, until: end)
                        } else {
                            StatColumn(icon: "heartline", label: "Interested", url: discoverURL, value: s.interestsLeft ?? 0)
                        }
                    }
                    .padding(.horizontal, 4)
                    .frame(height: 58)
                    HStack(spacing: 8) {
                        WidgetButton(title: "Open Discover", icon: "arrow", url: discoverURL, filled: true)
                        WidgetButton(title: "Today\u{2019}s word", icon: "sun", url: wordURL(entry.date))
                    }
                }
                .padding(16)
            }
            .widgetURL(discoverURL)
        }
    }
}

/// Lock screen, round: a heart and the count. Nothing else.
private struct CircularView: View {
    let entry: AlarinaEntry

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: -1) {
                Glyph("heart", size: 13)
                Text(entry.snapshot.signedIn ? "\(entry.snapshot.total)" : "–")
                    .font(.system(size: 20, weight: .heavy, design: .rounded))
                    .minimumScaleFactor(0.6)
            }
            .widgetAccentable()
        }
        .widgetURL(discoverURL)
    }
}

/// Lock screen, wide: "Updates" (never the app's name) and the count.
private struct RectangularView: View {
    let entry: AlarinaEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Label { Text("Updates") } icon: { Glyph("heart", size: 14) }
                .font(.system(size: 14, weight: .bold, design: .rounded))
                .widgetAccentable()
            Text(entry.snapshot.total > 0 ? "\(entry.snapshot.total) new for you" : "All caught up")
                .font(.system(size: 13, weight: .semibold))
            if entry.snapshot.unread > 0 {
                Text("\(entry.snapshot.unread) unread")
                    .font(.system(size: 12))
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetURL(discoverURL)
    }
}

private struct InlineView: View {
    let entry: AlarinaEntry
    var body: some View {
        Label { Text(entry.snapshot.total > 0 ? "\(entry.snapshot.total) new" : "All caught up") } icon: { Glyph("heart", size: 12) }
    }
}

struct AlarinaWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: AlarinaEntry

    var body: some View {
        if entry.showWord, family != .accessoryCircular, family != .accessoryInline {
            WordWidgetView(entry: WordEntry(date: entry.date, text: entry.word, theme: entry.wordTheme))
        } else {
            dashboard
        }
    }

    @ViewBuilder private var dashboard: some View {
        switch family {
        case .accessoryCircular:
            CircularView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .accessoryRectangular:
            RectangularView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .accessoryInline:
            InlineView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .systemMedium:
            MediumView(entry: entry).containerBackground(for: .widget) { Color("surface") }
        case .systemLarge:
            LargeView(entry: entry).containerBackground(for: .widget) { Color("surface") }
        default:
            SmallView(entry: entry).containerBackground(for: .widget) { Color("surface") }
        }
    }
}

struct AlarinaWidget: Widget {
    let kind = "widget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: AlarinaWidgetIntent.self, provider: AlarinaProvider()) { entry in
            AlarinaWidgetView(entry: entry)
        }
        .configurationDisplayName("MyAlárinà")
        .description("What’s waiting for you, the word for the day, or both. Touch and hold to choose.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
        .contentMarginsDisabled()
    }
}

// MARK: - Word for the day (ADR 0072)
//
// A kind word on the Home or Lock Screen, a new one each day. The app shares the list of words
// (src/lib/widget.ios.ts, "words"); the widget picks the day's word itself, so it changes every
// morning without the app being opened. Only the word: never a name, a photo or the app's name.

struct WordItem: Codable {
    var text: String
    /// The word's theme (WORTHY, LOVED, …): picks the photo behind it, as in the app.
    var theme: String?
}

struct WordEntry: TimelineEntry {
    let date: Date
    let text: String?
    var theme: String? = nil
}

// MARK: - The photo behind the word: the same calm photos as the app's word card
// (src/features/word-of-the-day.tsx › BACKDROPS), the same one on the same day.

private struct Backdrop {
    let image: String
    /// The dark wash, measured in the app so white text stays readable.
    let dim: Double
}

private let backdropsByTheme: [String: [Backdrop]] = {
    let warmBlur = Backdrop(image: "bg-warm-blur", dim: 0.4)
    let stillSunset = Backdrop(image: "bg-still-sunset", dim: 0.4)
    let lagosSunset = Backdrop(image: "bg-lagos-sunset", dim: 0.5)
    let seaHorizon = Backdrop(image: "bg-sea-horizon", dim: 0.4)
    let hazyHills = Backdrop(image: "bg-hazy-hills", dim: 0.28)
    let abuja = Backdrop(image: "bg-abuja", dim: 0.28)
    let seaDusk = Backdrop(image: "bg-sea-dusk", dim: 0.28)
    let mistyMountains = Backdrop(image: "bg-misty-mountains", dim: 0.28)
    let cityFog = Backdrop(image: "bg-city-fog", dim: 0.28)
    let seaNight = Backdrop(image: "bg-sea-night", dim: 0.28)
    return [
        "WORTHY": [warmBlur, stillSunset, lagosSunset],
        "LOVED": [stillSunset, warmBlur, lagosSunset],
        "HOPEFUL": [seaHorizon, hazyHills, abuja],
        "OPEN": [hazyHills, seaHorizon, abuja],
        "PATIENT": [seaDusk, mistyMountains, cityFog],
        "AT_PEACE": [mistyMountains, seaDusk, cityFog],
        "CONFIDENT": [seaNight, hazyHills, lagosSunset],
    ]
}()

/// Today's photo for a theme, counted in local days exactly as the app does.
private func backdrop(for theme: String?, on date: Date) -> Backdrop {
    let list = backdropsByTheme[theme ?? "LOVED"] ?? backdropsByTheme["LOVED"]!
    let local = date.timeIntervalSince1970 + Double(TimeZone.current.secondsFromGMT(for: date))
    let day = Int((local / 86_400).rounded(.down))
    return list[((day % list.count) + list.count) % list.count]
}

/// The photo with its wash; flat coral before the app has shared any words.
private struct WordBackground: View {
    let entry: WordEntry
    var body: some View {
        if entry.text == nil {
            coral
        } else {
            let b = backdrop(for: entry.theme, on: entry.date)
            Image(b.image)
                .resizable()
                .scaledToFill()
                .overlay(Color.black.opacity(b.dim))
                .overlay(LinearGradient(colors: [.black.opacity(0.15), .black.opacity(0), .black.opacity(0.45)], startPoint: .top, endPoint: .bottom))
        }
    }
}

private let sampleWord = "I am loved by the people around me, and more love is on its way."

private func loadWords() -> [WordItem] {
    guard
        let raw = UserDefaults(suiteName: appGroup)?.string(forKey: "words"),
        let data = raw.data(using: .utf8),
        let words = try? JSONDecoder().decode([WordItem].self, from: data)
    else { return [] }
    return words
}

private func word(for date: Date, in words: [WordItem]) -> WordItem? {
    guard !words.isEmpty else { return nil }
    let day = wordDay(date)
    return words[((day % words.count) + words.count) % words.count]
}

struct WordProvider: TimelineProvider {
    func placeholder(in context: Context) -> WordEntry {
        WordEntry(date: .now, text: sampleWord)
    }

    func getSnapshot(in context: Context, completion: @escaping (WordEntry) -> Void) {
        let item = context.isPreview ? WordItem(text: sampleWord, theme: "LOVED") : word(for: .now, in: loadWords())
        completion(WordEntry(date: .now, text: item?.text, theme: item?.theme))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WordEntry>) -> Void) {
        // A week of words, each starting at midnight; then ask again.
        let words = loadWords()
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        let entries = (0..<7).map { i -> WordEntry in
            let date = i == 0 ? Date.now : (calendar.date(byAdding: .day, value: i, to: today) ?? .now)
            let item = word(for: date, in: words)
            return WordEntry(date: date, text: item?.text, theme: item?.theme)
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

private struct WordLabel: View {
    var title = "Word for the day"
    var body: some View {
        HStack(spacing: 5) {
            Glyph("sun", size: 12)
            Text(title).font(.system(size: 11, weight: .semibold, design: .rounded)).lineLimit(1)
        }
        .padding(.horizontal, 9)
        .frame(height: 24)
        .background { GlassFill() }
    }
}

/// Frosted glass over the photo: a light veil and a hairline edge, crisp at any size.
private struct GlassFill: View {
    var body: some View {
        Capsule()
            .fill(Color.white.opacity(0.18))
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.35), lineWidth: 0.6))
    }
}

/// The word's theme in plain words, as in the app ("I am loved").
private func themeLine(_ theme: String?) -> String {
    switch theme {
    case "WORTHY": return "I am worthy"
    case "CONFIDENT": return "I am confident"
    case "PATIENT": return "I am patient"
    case "OPEN": return "I am open"
    case "AT_PEACE": return "I am at peace"
    case "HOPEFUL": return "I am hopeful"
    default: return "I am loved"
    }
}

/// A big opening quote mark, the editorial touch above the word.
private struct QuoteMark: View {
    var size: CGFloat = 54
    var body: some View {
        Text("\u{201C}")
            .font(.system(size: size, weight: .bold, design: .serif))
            .opacity(0.9)
            .frame(height: size * 0.42, alignment: .top)
            .padding(.top, size * 0.08)
    }
}

/// Under the word: a short bar, the theme, and our tag.
private struct Signature: View {
    let theme: String?
    var size: CGFloat = 13
    var showTheme = true
    var body: some View {
        HStack(spacing: 8) {
            Capsule().fill(Color.white).frame(width: 18, height: 2)
            if showTheme {
                Text(themeLine(theme)).font(.system(size: size, weight: .semibold, design: .rounded)).lineLimit(1)
                Spacer(minLength: 6)
            }
            WordTag(size: size - 2)
            if !showTheme { Spacer(minLength: 0) }
        }
    }
}

private struct WordSmallView: View {
    let entry: WordEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                WordLabel(title: "Today")
                Spacer(minLength: 0)
                Glyph("share", size: 15)
            }
            Spacer(minLength: 6)
            Text(entry.text ?? "Love finds you through your people.")
                .font(.system(size: 15, weight: .medium, design: .serif))
                .tracking(-0.2)
                .lineSpacing(1)
                .minimumScaleFactor(0.65)
                .lineLimit(5)
            Signature(theme: entry.theme, size: 11, showTheme: false)
                .padding(.top, 8)
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .shadow(color: .black.opacity(0.3), radius: 6, y: 1)
        .widgetURL(shareWordURL(entry.date))
    }
}

private struct WordMediumView: View {
    let entry: WordEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                WordLabel()
                Spacer()
                Glyph("heartline", size: 20)
            }
            Spacer(minLength: 6)
            Text(entry.text ?? "Love finds you through your people.")
                .font(.system(size: 18, weight: .medium, design: .serif))
                .tracking(-0.2)
                .minimumScaleFactor(0.7)
                .lineLimit(3)
            HStack(spacing: 10) {
                Signature(theme: entry.theme, size: 12)
                // Straight to the share sheet (WhatsApp, Status, anywhere), as a picture.
                Link(destination: shareWordURL(entry.date)) {
                    Glyph("share", size: 15)
                        .frame(width: 34, height: 34)
                        .background { GlassFill() }
                }
            }
            .padding(.top, 8)
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .shadow(color: .black.opacity(0.3), radius: 6, y: 1)
        .widgetURL(wordURL(entry.date))
    }
}

/// Our tag under the word, as on the app's word card.
private struct WordTag: View {
    var size: CGFloat = 12
    var body: some View {
        Text("MyAl\u{E1}rin\u{E0}")
            .font(.system(size: size, weight: .bold, design: .rounded))
            .tracking(1.0)
            .opacity(0.7)
            .lineLimit(1)
    }
}

/// The word, large: room for the whole line, and Share at the bottom.
private struct WordLargeView: View {
    let entry: WordEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                WordLabel()
                Spacer()
                Glyph("heartline", size: 22)
            }
            Spacer(minLength: 8)
            QuoteMark(size: 56)
            Text(entry.text ?? "Love finds you through your people.")
                .font(.system(size: 27, weight: .medium, design: .serif))
                .tracking(-0.4)
                .lineSpacing(2)
                .minimumScaleFactor(0.6)
                .lineLimit(6)
                .padding(.top, 6)
            Signature(theme: entry.theme, size: 13)
                .padding(.top, 14)
            Spacer(minLength: 8)
            Link(destination: shareWordURL(entry.date)) {
                HStack(spacing: 7) {
                    Glyph("share", size: 15)
                    Text("Share the word").font(.system(size: 14, weight: .semibold, design: .rounded))
                }
                .frame(maxWidth: .infinity)
                .frame(height: 42)
                .background { GlassFill() }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .shadow(color: .black.opacity(0.3), radius: 6, y: 1)
        .widgetURL(wordURL(entry.date))
    }
}

/// Lock screen: the word alone.
private struct WordRectangularView: View {
    let entry: WordEntry

    var body: some View {
        Text(entry.text ?? "Love finds you through your people.")
            .font(.system(size: 13, weight: .medium, design: .serif))
            .minimumScaleFactor(0.8)
            .lineLimit(3)
            .frame(maxWidth: .infinity, alignment: .leading)
            .widgetAccentable()
            .widgetURL(wordURL(entry.date))
    }
}

struct WordWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WordEntry

    var body: some View {
        switch family {
        case .accessoryRectangular:
            WordRectangularView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .systemMedium:
            WordMediumView(entry: entry).containerBackground(for: .widget) { WordBackground(entry: entry) }
        case .systemLarge:
            WordLargeView(entry: entry).containerBackground(for: .widget) { WordBackground(entry: entry) }
        default:
            WordSmallView(entry: entry).containerBackground(for: .widget) { WordBackground(entry: entry) }
        }
    }
}

struct WordWidget: Widget {
    let kind = "word"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: WordProvider()) { entry in
            WordWidgetView(entry: entry)
        }
        .configurationDisplayName("Word for the day")
        .description("A kind word, new every day. Never names or photos.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
        .contentMarginsDisabled()
    }
}

#Preview(as: .systemSmall) {
    AlarinaWidget()
} timeline: {
    AlarinaEntry(date: .now, snapshot: .preview)
    AlarinaEntry(date: .now, snapshot: Snapshot(signedIn: true, fresh: 0, unread: 0, open: true))
}

#Preview(as: .systemMedium) {
    AlarinaWidget()
} timeline: {
    AlarinaEntry(date: .now, snapshot: .preview)
}
