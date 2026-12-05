import ActivityKit
import SwiftUI
import WidgetKit

// The pass countdown (Dynamic Island + lock screen), like a ride's ETA: how long your pass has
// left and how many people you haven't seen yet. Discreet (CLAUDE.md §6.12): never a name, photo
// or circle name, and nothing that says what the app is for.

// Keep in step with modules/alarina-live-activity/ios/AlarinaPassAttributes.swift.
struct AlarinaPassAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var left: Int
        var endsAt: Date
    }

    var circleId: String
    var startedAt: Date
}

private let coral = Color("coralDeep")

private func link(_ circleId: String) -> URL {
    URL(string: "alarina://discover?circle=\(circleId)") ?? URL(string: "alarina://discover")!
}

private func leftText(_ n: Int) -> String {
    n == 0 ? "Seen everyone" : n == 1 ? "1 to see" : "\(n) to see"
}

/// The ticket mark used in every size.
private struct PassMark: View {
    var size: CGFloat = 22
    var body: some View {
        ZStack {
            Circle().fill(coral)
            Image(systemName: "ticket.fill")
                .font(.system(size: size * 0.46, weight: .bold))
                .foregroundStyle(.white)
        }
        .frame(width: size, height: size)
    }
}

/// Counts down by itself; no updates needed.
private struct Countdown: View {
    let endsAt: Date
    var font: Font = .system(.body, design: .rounded).weight(.bold)
    var body: some View {
        Text(timerInterval: Date.now...max(endsAt, Date.now), countsDown: true)
            .font(font)
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
    }
}

private struct Progress: View {
    let start: Date
    let end: Date
    var body: some View {
        ProgressView(timerInterval: start...max(end, start.addingTimeInterval(1)), countsDown: true) {
            EmptyView()
        } currentValueLabel: {
            EmptyView()
        }
        .progressViewStyle(.linear)
        .tint(coral)
    }
}

private struct LockScreen: View {
    let context: ActivityViewContext<AlarinaPassAttributes>
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 10) {
                PassMark(size: 34)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Your pass ends in")
                        .font(.system(.subheadline, design: .rounded).weight(.semibold))
                        .foregroundStyle(.secondary)
                    Text(leftText(context.state.left))
                        .font(.system(.footnote, design: .rounded).weight(.semibold))
                        .foregroundStyle(coral)
                }
                Spacer(minLength: 8)
                Countdown(endsAt: context.state.endsAt, font: .system(size: 28, weight: .heavy, design: .rounded))
                    .frame(maxWidth: 130, alignment: .trailing)
            }
            Progress(start: context.attributes.startedAt, end: context.state.endsAt)
        }
        .padding(16)
    }
}

struct AlarinaPassLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: AlarinaPassAttributes.self) { context in
            LockScreen(context: context)
                .activityBackgroundTint(Color(.systemBackground).opacity(0.92))
                .activitySystemActionForegroundColor(coral)
                .widgetURL(link(context.attributes.circleId))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 8) {
                        PassMark(size: 30)
                        VStack(alignment: .leading, spacing: 0) {
                            Text("Your pass")
                                .font(.system(.subheadline, design: .rounded).weight(.bold))
                            Text(leftText(context.state.left))
                                .font(.system(.caption, design: .rounded).weight(.semibold))
                                .foregroundStyle(coral)
                        }
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 0) {
                        Countdown(endsAt: context.state.endsAt, font: .system(size: 22, weight: .heavy, design: .rounded))
                        Text("left")
                            .font(.system(.caption2, design: .rounded).weight(.semibold))
                            .foregroundStyle(.secondary)
                    }
                    .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        Progress(start: context.attributes.startedAt, end: context.state.endsAt)
                        HStack {
                            Text(context.state.left > 0 ? "Open Discover" : "Pass ending soon")
                                .font(.system(.footnote, design: .rounded).weight(.bold))
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.system(size: 11, weight: .bold))
                        }
                        .foregroundStyle(coral)
                    }
                    .padding(.horizontal, 4)
                    .padding(.top, 4)
                }
            } compactLeading: {
                PassMark(size: 22)
            } compactTrailing: {
                Countdown(endsAt: context.state.endsAt, font: .system(.footnote, design: .rounded).weight(.bold))
                    .foregroundStyle(coral)
                    .frame(maxWidth: 56)
            } minimal: {
                PassMark(size: 22)
            }
            .widgetURL(link(context.attributes.circleId))
            .keylineTint(coral)
        }
    }
}
