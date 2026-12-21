import ExpoModulesCore
import GroupActivities

/// What JS passes to `startActivity()`.
struct ActivityRecord: Record {
  @Field var type: String = ""
  @Field var title: String = ""
  @Field var subtitle: String? = nil
  @Field var category: String = "generic"
  @Field var fallbackUrl: String? = nil
  @Field var data: String = "null"  // JSON
}

struct SendOptions: Record {
  @Field var to: [String]? = nil  // nil = everyone
  @Field var reliable: Bool = true
}

/// The thing people do together. iOS sends it to everyone's phone, so it must be `Codable` (turned into bytes and back).
///
/// Apple wants one Swift type per kind of activity, but JS can't create Swift types. So there's a single type for
/// all of them, and `type` says which one it is.
struct SharedActivity: GroupActivity, Sendable {
  // Must be unique, and the same on every phone: that's how iOS finds the right app.
  static let activityIdentifier = (Bundle.main.bundleIdentifier ?? "app") + ".expo-group-activity"

  let type: String
  let title: String
  let subtitle: String?
  let category: String
  let fallbackUrl: URL?
  let data: String

  init(_ record: ActivityRecord) throws {
    guard !record.type.isEmpty, !record.title.isEmpty else {
      throw InvalidActivityException("An activity needs a `type` and a `title`.")
    }
    guard Self.categories[record.category] != nil else {
      let names = Self.categories.keys.sorted().joined(separator: ", ")
      throw InvalidActivityException("Unknown category '\(record.category)'. Use one of: \(names).")
    }
    if let string = record.fallbackUrl {
      guard let url = URL(string: string), url.scheme?.hasPrefix("http") == true else {
        throw InvalidActivityException("`fallbackUrl` should be an http(s) address, not '\(string)'.")
      }
      fallbackUrl = url
    } else {
      fallbackUrl = nil
    }
    type = record.type
    title = record.title
    subtitle = record.subtitle
    category = record.category
    data = record.data
  }

  /// What iOS shows in the invitation.
  var metadata: GroupActivityMetadata {
    var metadata = GroupActivityMetadata()
    metadata.title = title
    metadata.subtitle = subtitle
    metadata.fallbackURL = fallbackUrl
    metadata.type = Self.categories[category] ?? .generic
    return metadata
  }

  /// The icon and wording of the invitation. Older iOS only knows the first few.
  private static let categories: [String: GroupActivityMetadata.ActivityType] = {
    var all: [String: GroupActivityMetadata.ActivityType] = [
      "generic": .generic, "watch": .watchTogether, "listen": .listenTogether, "play": .playTogether,
      "workout": .generic, "shop": .generic, "read": .generic, "explore": .generic, "learn": .generic, "create": .generic,
    ]
    if #available(iOS 17.0, tvOS 17.0, *) {
      all["workout"] = .workoutTogether
      all["shop"] = .shopTogether
      all["read"] = .readTogether
      all["explore"] = .exploreTogether
      all["learn"] = .learnTogether
      all["create"] = .createTogether
    }
    return all
  }()

  var payload: [String: Any] {
    [
      "type": type, "title": title, "subtitle": subtitle ?? NSNull(), "category": category,
      "fallbackUrl": fallbackUrl?.absoluteString ?? NSNull(), "data": data,
    ]
  }
}
