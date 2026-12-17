import AVKit
import UIKit

/// Info panel content: title, second line, description, genre, rating, artwork and chapters.
enum Metadata {
  static func item(_ identifier: AVMetadataIdentifier, _ value: NSCopying & NSObjectProtocol, dataType: String? = nil) -> AVMetadataItem {
    let item = AVMutableMetadataItem()
    item.identifier = identifier
    item.value = value
    item.extendedLanguageTag = "und"
    if let dataType { item.dataType = dataType }
    return item.copy() as! AVMetadataItem
  }

  static func items(for record: PlayerItemRecord) -> [AVMetadataItem] {
    var items = [item(.commonIdentifierTitle, record.title as NSString)]
    if let subtitle = record.subtitle { items.append(item(.iTunesMetadataTrackSubTitle, subtitle as NSString)) }
    if let overview = record.overview { items.append(item(.commonIdentifierDescription, overview as NSString)) }
    if let genre = record.genre { items.append(item(.quickTimeMetadataGenre, genre as NSString)) }
    if let rating = record.contentRating { items.append(item(.iTunesMetadataContentRating, rating as NSString)) }
    return items
  }

  /// Chapter markers for the scrubbing bar; a marker without duration lasts until the next one. `time` maps a time
  /// in the film onto the item's timeline (AetherEngine's items can run on their own).
  static func chapters(_ chapters: [ChapterRecord], time: (Double) -> Double = { $0 }) -> AVNavigationMarkersGroup {
    let markers = chapters.map { chapter in
      AVTimedMetadataGroup(
        items: [item(.commonIdentifierTitle, chapter.title as NSString)],
        timeRange: CMTimeRange(start: CMTime(seconds: time(chapter.startSeconds), preferredTimescale: 600), duration: .zero)
      )
    }
    return AVNavigationMarkersGroup(title: nil, timedNavigationMarkers: markers)
  }

  static func loadImage(_ url: URL?, completion: @escaping @MainActor (UIImage?) -> Void) {
    guard let url else { return }
    URLSession.shared.dataTask(with: url) { data, _, _ in
      let image = data.flatMap(UIImage.init(data:))
      DispatchQueue.main.async { MainActor.assumeIsolated { completion(image) } }
    }.resume()
  }

  static func loadArtwork(_ url: URL?, completion: @escaping @MainActor (AVMetadataItem?) -> Void) {
    loadImage(url) { image in
      guard let data = image?.jpegData(compressionQuality: 0.9) else { return completion(nil) }
      completion(item(.commonIdentifierArtwork, data as NSData, dataType: kCMMetadataBaseDataType_JPEG as String))
    }
  }
}
