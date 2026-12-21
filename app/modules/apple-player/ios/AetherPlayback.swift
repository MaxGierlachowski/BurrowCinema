import AVKit
import AetherEngine
import Combine
import UIKit

/**
 AetherEngine under Apple's player UI: it reads the file from Jellyfin on the device, turns what AVPlayer cannot play
 (DTS, TrueHD, Matroska) into what it can and hands its AVPlayer to the controller, so the remote, info panel, track
 menus and Now Playing stay Apple's. On Apple TV it owns the TV's display switch (AetherEngine docs/guide.md, tvOS
 host setup).
 Picture subtitles (PGS, DVD, DVB) are drawn here over the video; text subtitles are renditions in the system menu.
 */
@MainActor
final class AetherPlayback {
  /// One engine for the app's lifetime (AetherEngine docs/guide.md, First player).
  private static var shared: AetherEngine?

  let engine: AetherEngine
  private let controller: AVPlayerViewController
  private let subtitleView = UIImageView()
  private var bag: Set<AnyCancellable> = []
  private var shownCue: Int?
  private var lastProgress = -1.0
  private var failed = false

  /// The engine's AVPlayer and item change on every reload (an audio track switch included).
  var onItem: ((AVPlayerItem) -> Void)?
  var onProgress: ((_ position: Double, _ duration: Double?, _ paused: Bool, _ buffering: Bool) -> Void)?
  var onEnd: (() -> Void)?
  var onError: ((String) -> Void)?

  init(controller: AVPlayerViewController) throws {
    if Self.shared == nil { Self.shared = try AetherEngine() }
    engine = Self.shared!
    self.controller = controller
    subtitleView.contentMode = .scaleToFill
    controller.contentOverlayView?.addSubview(subtitleView)
    observe()
  }

  /// Seconds on the engine's clock (the film's own time), for progress, resume and the subtitles.
  var position: Double { engine.clock.currentTime }

  func load(_ record: PlayerItemRecord, url: URL, metadata: [AVMetadataItem]) {
    failed = false
    shownCue = nil
    subtitleView.image = nil
    var options = LoadOptions()
    options.httpHeaders = record.headers
    options.audioBridgeMode = record.losslessAudio ? .lossless : .surroundCompat
    // Text subtitles and every audio track go to the system's own menus.
    options.prepareNativeSubtitles = true
    options.nativeAudioTrackMenu = true
    options.externalSubtitles = record.subtitleFiles.compactMap { file in
      file.url.map { ExternalSubtitleTrack(url: $0, name: file.label, language: file.language) }
    }
    options.initialSubtitleTrackID = record.subtitleStreamIndex >= 0 ? record.subtitleStreamIndex : nil
    // Mirrors the TV's Match Content setting; false would tone-map HDR to SDR (AetherEngine docs/api.md, Display and
    // HDR). The iPhone's display shows HDR itself, so it keeps the default.
    #if os(tvOS)
      options.matchContentEnabled = controller.view.window?.avDisplayManager.isDisplayCriteriaMatchingEnabled ?? true
    #endif
    engine.setExternalMetadata(metadata)
    // The start position goes with the load: a seek right after it restarts the stream (device test 2026-12-17).
    let start = record.startSeconds > 0 ? record.startSeconds : nil
    let audio = record.audioStreamIndex.map { Int32($0) }
    Task { [weak self] in
      do {
        try await self?.engine.load(url: url, startPosition: start, options: options, audioSourceStreamIndex: audio)
      } catch is CancellationError {
        // A newer load replaced this one (AetherEngine docs/api.md, How a load ends).
      } catch {
        self?.fail(error.localizedDescription)
      }
    }
  }

  func setMetadata(_ items: [AVMetadataItem]) {
    engine.setExternalMetadata(items)
  }

  func seek(to seconds: Double) {
    Task { await engine.seek(to: seconds) }
  }

  /// The picture subtitle with this stream index (the container's, as Jellyfin counts), or none.
  func selectPictureSubtitle(_ streamIndex: Int) {
    if streamIndex >= 0 {
      engine.selectSubtitleTrack(index: streamIndex)
    } else {
      engine.clearSubtitle()
    }
  }

  /// A text subtitle from the system's menu replaces a picture subtitle.
  func textSubtitleSelected() {
    if case .image = engine.subtitleCues.first?.body { engine.clearSubtitle() }
  }

  /// Ends the session. Before Apple's player takes over the TV keeps its mode; leaving playback resets it.
  func stop(leavingPlayback: Bool) {
    bag.removeAll()
    subtitleView.removeFromSuperview()
    engine.stop(resetDisplayCriteria: leavingPlayback)
  }

  /// For the playback log and the info panel: decoders and how the sound reaches the TV.
  var summary: String {
    "engine=aether video=\(engine.activeVideoDecoder ?? "?") audio=\(engine.activeAudioDecoder ?? "?") delivery=\(engine.audioDelivery.rawValue)"
  }

  // MARK: Engine state

  private func observe() {
    engine.$currentAVPlayer.sink { [weak self] player in
      self?.controller.player = player
    }.store(in: &bag)
    engine.$currentAVPlayerItem.compactMap { $0 }.sink { [weak self] item in
      self?.onItem?(item)
    }.store(in: &bag)
    engine.$state.sink { [weak self] state in
      switch state {
      case .ended: self?.onEnd?()
      case .error(let message): self?.fail(message)
      default: break
      }
    }.store(in: &bag)
    // The software route draws into its own layer, which Apple's player UI cannot show (AetherEngine docs/guide.md,
    // currentAVPlayer); the rule never routes such titles here, so it counts as a failure.
    engine.$videoRoute.sink { [weak self] route in
      if route == .software { self?.fail(tr("Video nur in Software", "Video only in software")) }
    }.store(in: &bag)
    engine.clock.$currentTime.sink { [weak self] seconds in
      self?.reportProgress(seconds)
    }.store(in: &bag)
    engine.clock.$sourceTime.combineLatest(engine.$subtitleCues).sink { [weak self] seconds, cues in
      self?.showSubtitle(at: seconds, cues: cues)
    }.store(in: &bag)
  }

  private func fail(_ message: String) {
    guard !failed else { return }
    failed = true
    onError?(message)
  }

  /// About once a second, like the time observer of Apple's player.
  private func reportProgress(_ seconds: Double) {
    guard abs(seconds - lastProgress) >= 1 || engine.state == .paused else { return }
    lastProgress = seconds
    let duration = engine.duration
    onProgress?(seconds, duration > 0 ? duration : nil, engine.state == .paused, engine.playbackPhase == .rebuffering)
  }

  // MARK: Picture subtitles

  /// Cues carry the film's own time, so they are matched against the engine's source clock.
  private func showSubtitle(at seconds: Double, cues: [SubtitleCue]) {
    let cue = cues.first { $0.startTime <= seconds && seconds < $0.endTime }
    guard let cue, case .image(let image) = cue.body else {
      subtitleView.image = nil
      shownCue = nil
      return
    }
    guard cue.id != shownCue, let overlay = controller.contentOverlayView else { return }
    shownCue = cue.id
    subtitleView.frame = Self.frame(of: image, in: videoRect(in: overlay.bounds))
    subtitleView.image = UIImage(cgImage: image.cgImage)
  }

  /// The video's rectangle in the overlay: the picture fitted to the screen.
  private func videoRect(in bounds: CGRect) -> CGRect {
    let size = controller.player?.currentItem?.presentationSize ?? .zero
    guard size.width > 0, size.height > 0 else { return bounds }
    return AVMakeRect(aspectRatio: size, insideRect: bounds)
  }

  /// `position` is relative to the subtitle canvas, which is mapped onto the video width-aligned and centred
  /// (AetherEngine SubtitleImage.canvasSize); without a canvas it is the video itself.
  private static func frame(of image: SubtitleImage, in video: CGRect) -> CGRect {
    var canvas = video
    if image.canvasSize.width > 0, image.canvasSize.height > 0 {
      let height = video.width * image.canvasSize.height / image.canvasSize.width
      canvas = CGRect(x: video.minX, y: video.midY - height / 2, width: video.width, height: height)
    }
    return CGRect(
      x: canvas.minX + image.position.minX * canvas.width,
      y: canvas.minY + image.position.minY * canvas.height,
      width: image.position.width * canvas.width,
      height: image.position.height * canvas.height
    )
  }
}
