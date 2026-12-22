import SwiftUI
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

    var total: Int { fresh + unread }

    static let signedOut = Snapshot(signedIn: false, fresh: 0, unread: 0, open: false)
    static let preview = Snapshot(signedIn: true, fresh: 4, unread: 2, open: true)

    static func load() -> Snapshot {
        guard
            let raw = UserDefaults(suiteName: appGroup)?.string(forKey: "snapshot"),
            let data = raw.data(using: .utf8),
            let snapshot = try? JSONDecoder().decode(Snapshot.self, from: data)
        else { return .signedOut }
        return snapshot
    }
}

struct AlarinaEntry: TimelineEntry {
    let date: Date
    let snapshot: Snapshot
}

struct AlarinaProvider: TimelineProvider {
    func placeholder(in context: Context) -> AlarinaEntry {
        AlarinaEntry(date: .now, snapshot: .preview)
    }

    func getSnapshot(in context: Context, completion: @escaping (AlarinaEntry) -> Void) {
        completion(AlarinaEntry(date: .now, snapshot: context.isPreview ? .preview : Snapshot.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AlarinaEntry>) -> Void) {
        // The app reloads the widget whenever it learns something new. The hourly refresh only
        // keeps the greeting right.
        let next = Calendar.current.date(byAdding: .hour, value: 1, to: .now) ?? .now.addingTimeInterval(3600)
        completion(Timeline(entries: [AlarinaEntry(date: .now, snapshot: Snapshot.load())], policy: .after(next)))
    }
}

// MARK: - Pieces

private let discoverURL = URL(string: "alarina://discover")!
private let chatsURL = URL(string: "alarina://chats")!
private let signInURL = URL(string: "alarina://sign-in")!

private func greeting(_ date: Date) -> String {
    switch Calendar.current.component(.hour, from: date) {
    case 5..<12: return "Good morning"
    case 12..<17: return "Good afternoon"
    default: return "Good evening"
    }
}

/// The brand tile: a white heart on frosted white.
private struct BrandMark: View {
    var size: CGFloat = 30
    var body: some View {
        Image(systemName: "heart.fill")
            .font(.system(size: size * 0.46, weight: .bold))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(.white.opacity(0.22), in: RoundedRectangle(cornerRadius: size * 0.32, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: size * 0.32, style: .continuous)
                    .strokeBorder(.white.opacity(0.35), lineWidth: 0.8)
            )
    }
}

/// A small "Open" pill with a live green dot.
private struct OpenPill: View {
    var body: some View {
        HStack(spacing: 4) {
            Circle().fill(Color(red: 0.19, green: 0.82, blue: 0.35)).frame(width: 6, height: 6)
            Text("Open").font(.system(size: 11, weight: .bold, design: .rounded))
        }
        .padding(.horizontal, 8)
        .frame(height: 20)
        .background(.white.opacity(0.2), in: Capsule())
    }
}

/// The coral background with two soft glows, like the app's Aurora.
private struct CoralBackground: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color("coralLight"), Color("coralDeep"), Color("coralNight")], startPoint: .topLeading, endPoint: .bottomTrailing)
            Circle()
                .fill(.white.opacity(0.28))
                .frame(width: 150, height: 150)
                .blur(radius: 40)
                .offset(x: 70, y: -70)
            Circle()
                .fill(Color("coralNight").opacity(0.6))
                .frame(width: 160, height: 160)
                .blur(radius: 50)
                .offset(x: -70, y: 80)
        }
    }
}

/// Big count and its label, or a calm caught-up line.
private struct Headline: View {
    let snapshot: Snapshot
    var big: CGFloat = 46

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !snapshot.signedIn {
                Text("Love finds you")
                    .font(.system(size: 19, weight: .heavy, design: .rounded))
                Text("Sign in to begin")
                    .font(.system(size: 12, weight: .semibold))
                    .opacity(0.85)
            } else if snapshot.total > 0 {
                Text("\(snapshot.total)")
                    .font(.system(size: big, weight: .heavy, design: .rounded))
                    .contentTransition(.numericText())
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
                Text("new for you")
                    .font(.system(size: 13, weight: .semibold))
                    .opacity(0.9)
            } else {
                Text("All caught up")
                    .font(.system(size: 20, weight: .heavy, design: .rounded))
                    .minimumScaleFactor(0.8)
                    .lineLimit(1)
                Text("Check back later")
                    .font(.system(size: 12, weight: .semibold))
                    .opacity(0.85)
            }
        }
    }
}

/// One tappable count in the medium widget.
private struct CountTile: View {
    let icon: String
    let value: Int
    let label: String
    let url: URL

    var body: some View {
        Link(destination: url) {
            HStack(spacing: 10) {
                Image(systemName: icon)
                    .font(.system(size: 14, weight: .bold))
                    .frame(width: 32, height: 32)
                    .background(.white.opacity(0.22), in: Circle())
                VStack(alignment: .leading, spacing: 0) {
                    Text("\(value)")
                        .font(.system(size: 22, weight: .heavy, design: .rounded))
                        .contentTransition(.numericText())
                    Text(label)
                        .font(.system(size: 11, weight: .semibold))
                        .opacity(0.85)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right")
                    .font(.system(size: 11, weight: .bold))
                    .opacity(0.6)
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .strokeBorder(.white.opacity(0.22), lineWidth: 0.8)
            )
        }
    }
}

// MARK: - Families

private struct SmallView: View {
    let entry: AlarinaEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center) {
                BrandMark()
                Spacer()
                if entry.snapshot.open { OpenPill() }
            }
            Spacer(minLength: 4)
            Headline(snapshot: entry.snapshot)
        }
        .padding(16)
        .foregroundStyle(.white)
        .widgetURL(entry.snapshot.signedIn ? discoverURL : signInURL)
    }
}

private struct MediumView: View {
    let entry: AlarinaEntry

    var body: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 8) {
                    BrandMark(size: 28)
                    if entry.snapshot.open { OpenPill() }
                }
                Spacer(minLength: 4)
                Text(greeting(entry.date))
                    .font(.system(size: 12, weight: .semibold))
                    .opacity(0.85)
                Headline(snapshot: entry.snapshot, big: 40)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            if entry.snapshot.signedIn {
                VStack(spacing: 8) {
                    CountTile(icon: "sparkles", value: entry.snapshot.fresh, label: "In Discover", url: discoverURL)
                    CountTile(icon: "bubble.left.and.bubble.right.fill", value: entry.snapshot.unread, label: "Unread chats", url: chatsURL)
                }
                .frame(width: 150)
            }
        }
        .padding(16)
        .foregroundStyle(.white)
        .widgetURL(entry.snapshot.signedIn ? discoverURL : signInURL)
    }
}

/// Lock screen, round: a heart and the count. Nothing else.
private struct CircularView: View {
    let entry: AlarinaEntry

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: -1) {
                Image(systemName: "heart.fill").font(.system(size: 12, weight: .bold))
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
            Label("Updates", systemImage: "heart.fill")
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
        Label(entry.snapshot.total > 0 ? "\(entry.snapshot.total) new" : "All caught up", systemImage: "heart.fill")
    }
}

struct AlarinaWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: AlarinaEntry

    var body: some View {
        switch family {
        case .accessoryCircular:
            CircularView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .accessoryRectangular:
            RectangularView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .accessoryInline:
            InlineView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .systemMedium:
            MediumView(entry: entry).containerBackground(for: .widget) { CoralBackground() }
        default:
            SmallView(entry: entry).containerBackground(for: .widget) { CoralBackground() }
        }
    }
}

struct AlarinaWidget: Widget {
    let kind = "widget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AlarinaProvider()) { entry in
            AlarinaWidgetView(entry: entry)
        }
        .configurationDisplayName("MyAlárinà")
        .description("What’s new for you, at a glance. Never names or photos.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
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
}

struct WordEntry: TimelineEntry {
    let date: Date
    let text: String?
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

private func word(for date: Date, in words: [WordItem]) -> String? {
    guard !words.isEmpty else { return nil }
    let day = Calendar.current.ordinality(of: .day, in: .era, for: date) ?? 0
    return words[day % words.count].text
}

struct WordProvider: TimelineProvider {
    func placeholder(in context: Context) -> WordEntry {
        WordEntry(date: .now, text: sampleWord)
    }

    func getSnapshot(in context: Context, completion: @escaping (WordEntry) -> Void) {
        completion(WordEntry(date: .now, text: context.isPreview ? sampleWord : word(for: .now, in: loadWords())))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WordEntry>) -> Void) {
        // A week of words, each starting at midnight; then ask again.
        let words = loadWords()
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        let entries = (0..<7).map { i -> WordEntry in
            let date = i == 0 ? Date.now : (calendar.date(byAdding: .day, value: i, to: today) ?? .now)
            return WordEntry(date: date, text: word(for: date, in: words))
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

private struct WordLabel: View {
    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "sun.max.fill").font(.system(size: 11, weight: .bold))
            Text("Word for the day").font(.system(size: 11, weight: .bold, design: .rounded))
        }
        .opacity(0.9)
    }
}

private struct WordSmallView: View {
    let entry: WordEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            WordLabel()
            Spacer(minLength: 0)
            Text(entry.text ?? "Love finds you through your people.")
                .font(.system(size: 16, weight: .medium, design: .serif))
                .minimumScaleFactor(0.65)
                .lineLimit(6)
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .widgetURL(discoverURL)
    }
}

private struct WordMediumView: View {
    let entry: WordEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                WordLabel()
                Spacer()
                BrandMark(size: 26)
            }
            Spacer(minLength: 0)
            Text(entry.text ?? "Love finds you through your people.")
                .font(.system(size: 21, weight: .medium, design: .serif))
                .minimumScaleFactor(0.7)
                .lineLimit(4)
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(.white)
        .widgetURL(discoverURL)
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
            .widgetURL(discoverURL)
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
            WordMediumView(entry: entry).containerBackground(for: .widget) { CoralBackground() }
        default:
            WordSmallView(entry: entry).containerBackground(for: .widget) { CoralBackground() }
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
