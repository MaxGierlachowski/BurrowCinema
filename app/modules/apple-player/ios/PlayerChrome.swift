import AVKit

/**
 What the app adds to Apple's player controls: the skip button ("Intro überspringen"), its own menus (audio of a server
 stream, picture subtitles, player, quality), the next episode, chapters and the "Technik" facts. Apple TV hands them
 to AVKit's own hooks (TvChrome). AVKit has none of these hooks on iOS (AVPlayerViewController.h, API_UNAVAILABLE(ios)),
 so the iPhone draws them over the video itself (PhoneChrome). PlayerSession talks to this protocol only.
 */
@MainActor
protocol PlayerChrome: AnyObject {
  var skip: SkipRecord? { get set }
  var menus: [MenuRecord] { get set }
  var upNext: UpNextRecord? { get set }
  /// Every new item (Apple's, or one of the engine's, which makes a new one on each reload). `time` maps a time in the
  /// film onto the item's timeline (AetherEngine presentationAxisMap).
  func itemChanged(_ item: AVPlayerItem, chapters: [ChapterRecord], time: @escaping (Double) -> Double)
  /// About once a second: the film's position and length.
  func progress(position: Double, duration: Double?)
}
