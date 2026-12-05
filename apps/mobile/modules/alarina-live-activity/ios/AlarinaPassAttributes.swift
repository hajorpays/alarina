import ActivityKit
import Foundation

// Keep in step with targets/widget/pass-activity.swift: ActivityKit matches the two by name and shape.
// Discreet by design (CLAUDE.md §6.12): no name, photo or circle name, only a time and a count.
public struct AlarinaPassAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// People in that circle you haven't answered yet.
    public var left: Int
    public var endsAt: Date
  }

  /// Which circle the pass is for, only to open Discover there. Never shown.
  public var circleId: String
  public var startedAt: Date
}
