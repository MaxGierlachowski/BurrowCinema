import ExpoModulesCore
import TVServices

/// Stored as property lists the extension reads (targets/top-shelf/ContentProvider.swift).
struct TopShelfItemRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var imageUrl: String?
  /// Watched share, 0 to 1.
  @Field var progress: Double?
  /// Deep link that opens the title.
  @Field var displayUrl: String = ""
  /// Deep link that plays it.
  @Field var playUrl: String = ""

  var propertyList: [String: Any] {
    var stored: [String: Any] = ["id": id, "title": title, "displayUrl": displayUrl, "playUrl": playUrl]
    if let imageUrl { stored["imageUrl"] = imageUrl }
    if let progress { stored["progress"] = progress }
    return stored
  }
}

struct TopShelfSectionRecord: Record {
  @Field var title: String = ""
  @Field var items: [TopShelfItemRecord] = []

  var propertyList: [String: Any] { ["title": title, "items": items.map(\.propertyList)] }
}

/// Hands the Top Shelf to the extension (targets/top-shelf) through the App Group and asks tvOS to show it again.
public final class TopShelfModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TopShelf")

    Function("setSections") { (sections: [TopShelfSectionRecord]) in
      guard
        let group = Bundle.main.object(forInfoDictionaryKey: "BurrowCinemaAppGroup") as? String,
        let defaults = UserDefaults(suiteName: group)
      else { return }
      defaults.set(sections.map(\.propertyList), forKey: "topShelfSections")
      TVTopShelfContentProvider.topShelfContentDidChange()
    }
  }
}
