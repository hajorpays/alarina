import ActivityKit
import ExpoModulesCore

/// The pass countdown in the Dynamic Island and on the lock screen. One at a time.
public class AlarinaLiveActivityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AlarinaLiveActivity")

    Function("isSupported") { () -> Bool in
      ActivityAuthorizationInfo().areActivitiesEnabled
    }

    /// Shows (or updates) the countdown for one pass and ends any other.
    AsyncFunction("showPass") { (circleId: String, endsAtMs: Double, left: Int) async throws in
      let endsAt = Date(timeIntervalSince1970: endsAtMs / 1000)
      let content = ActivityContent(
        state: AlarinaPassAttributes.ContentState(left: left, endsAt: endsAt),
        staleDate: endsAt
      )
      let all = Activity<AlarinaPassAttributes>.activities
      for other in all where other.attributes.circleId != circleId {
        await other.end(nil, dismissalPolicy: .immediate)
      }
      if let current = all.first(where: { $0.attributes.circleId == circleId }) {
        await current.update(content)
        return
      }
      guard ActivityAuthorizationInfo().areActivitiesEnabled, endsAt > Date() else { return }
      _ = try Activity.request(
        attributes: AlarinaPassAttributes(circleId: circleId, startedAt: Date()),
        content: content,
        pushType: nil
      )
    }

    AsyncFunction("endAll") { () async in
      for activity in Activity<AlarinaPassAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }
  }
}
