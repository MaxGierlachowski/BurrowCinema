import TVServices

/// The app's row on the Apple TV home screen (Top Shelf) when Burrow Cinema sits in the top row: what the app last
/// published (modules/top-shelf), as sections of landscape stills with progress. Selecting one opens the title,
/// Play starts it.
final class ContentProvider: TVTopShelfContentProvider {
  override func loadTopShelfContent() async -> (any TVTopShelfContent)? {
    guard
      let group = Bundle.main.object(forInfoDictionaryKey: "BurrowCinemaAppGroup") as? String,
      let stored = UserDefaults(suiteName: group)?.array(forKey: "topShelfSections") as? [[String: Any]]
    else { return nil }
    let sections = stored.compactMap(section)
    return sections.isEmpty ? nil : TVTopShelfSectionedContent(sections: sections)
  }

  private func section(_ stored: [String: Any]) -> TVTopShelfItemCollection<TVTopShelfSectionedItem>? {
    let items = (stored["items"] as? [[String: Any]] ?? []).compactMap(item)
    guard !items.isEmpty else { return nil }
    let collection = TVTopShelfItemCollection(items: items)
    collection.title = stored["title"] as? String
    return collection
  }

  private func item(_ stored: [String: Any]) -> TVTopShelfSectionedItem? {
    guard
      let id = stored["id"] as? String,
      let display = (stored["displayUrl"] as? String).flatMap(URL.init(string:)),
      let play = (stored["playUrl"] as? String).flatMap(URL.init(string:))
    else { return nil }
    let item = TVTopShelfSectionedItem(identifier: id)
    item.title = stored["title"] as? String
    item.imageShape = .hdtv
    if let image = (stored["imageUrl"] as? String).flatMap(URL.init(string:)) {
      item.setImageURL(image, for: [.screenScale1x, .screenScale2x])
    }
    if let progress = stored["progress"] as? Double { item.playbackProgress = progress }
    item.displayAction = TVTopShelfAction(url: display)
    item.playAction = TVTopShelfAction(url: play)
    return item
  }
}
