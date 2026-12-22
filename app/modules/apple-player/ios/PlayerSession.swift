import AVKit
import AetherEngine
import OSLog
import UIKit

typealias SendEvent = (_ name: String, _ body: [String: Any?]) -> Void

#if os(tvOS)
  typealias PlatformChrome = TvChrome
#else
  typealias PlatformChrome = PhoneChrome
#endif

/**
 One playback in Apple's own player: remote or touch controls, subtitles, speeds and Now Playing come from
 AVPlayerViewController. It is presented full screen, which on Apple TV is what lets tvOS switch the TV to the film's
 dynamic range and frame rate. What the app adds (skip, menus, next episode, chapters, Technik) goes through
 PlayerChrome. JavaScript reports progress to Jellyfin and decides what plays next.
 Behind the same controller plays either Apple's AVPlayer (a file or the server's stream) or AetherEngine
 (AetherPlayback), which reads files AVPlayer cannot and hands it its own AVPlayer.
 */
@MainActor
final class PlayerSession: NSObject, AVPlayerViewControllerDelegate {
  /**
   The User-Agent of the player's requests, also sent by JavaScript when it starts a server stream ahead (warmUpHls).
   Jellyfin keys a stream it converts by file, User-Agent, device and play session, so with one User-Agent the player
   takes over the stream started for it instead of the server starting it again.
   */
  nonisolated static let userAgent: String = {
    let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0.0"
    let os = ProcessInfo.processInfo.operatingSystemVersion
    #if os(tvOS)
      let system = "tvOS"
    #else
      let system = "iOS"
    #endif
    return "burrow-cinema/\(version) \(system)/\(os.majorVersion).\(os.minorVersion)"
  }()

  private let controller = AVPlayerViewController()
  private let player = AVPlayer()
  private let send: SendEvent
  private var timeObserver: Any?
  private var observations: [NSKeyValueObservation] = []
  private var notifications: [NSObjectProtocol] = []
  private var record = PlayerItemRecord()
  private var startPending = false
  /// Set while AetherEngine plays.
  private var aether: AetherPlayback?
  private let notice = NoticeView()
  private var chrome: PlatformChrome!
  /// What actually plays, readable with `log stream` or Console: no addresses, tokens or titles.
  private let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "Burrow Cinema", category: "player")
  private var closed = false
  /// iPhone: the tracks selected in the item, to tell which one the viewer changed (observeTrackChoice).
  private var selectionObserver: NSObjectProtocol?
  private var knownSelection: [AVMediaCharacteristic: AVMediaSelectionOption?]?

  /** Still on screen: a new title (the next episode) plays in it instead of opening another player. */
  var isActive: Bool { !closed }

  var upNext: UpNextRecord? {
    get { chrome.upNext }
    set { chrome.upNext = newValue }
  }

  var skip: SkipRecord? {
    get { chrome.skip }
    set { chrome.skip = newValue }
  }

  var menus: [MenuRecord] {
    get { chrome.menus }
    set { chrome.menus = newValue }
  }

  init(send: @escaping SendEvent) {
    self.send = send
    super.init()
    controller.player = player
    controller.delegate = self
    controller.modalPresentationStyle = .fullScreen
    let rows = { [weak self] in self?.technicalRows() ?? [] }
    #if os(tvOS)
      // The header documents no default, Apple's guide says the player applies the criteria itself: set it explicitly.
      controller.appliesPreferredDisplayCriteriaAutomatically = true
      chrome = TvChrome(controller: controller, send: send, technicalRows: rows)
    #else
      chrome = PhoneChrome(controller: controller, send: send, technicalRows: rows) { [weak self] in self?.seek(to: $0) }
    #endif
    timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 1, preferredTimescale: 600), queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.reportProgress() }
    }
  }

  func present(_ record: PlayerItemRecord, from presenter: UIViewController) {
    load(record)
    presenter.present(controller, animated: true)
  }

  /** Plays another stream in the same player: a new audio track or version, the other player, the next episode. */
  func load(_ record: PlayerItemRecord) {
    guard let url = record.url else {
      send("onError", ["message": tr("Keine Adresse zum Abspielen", "No address to play")])
      return
    }
    self.record = record
    if record.playsInEngine {
      loadInEngine(record, url: url)
    } else {
      loadInApplePlayer(record, url: url)
    }
    notice.show(record.notice, in: controller.contentOverlayView)
  }

  private func loadInApplePlayer(_ record: PlayerItemRecord, url: URL) {
    if let aether {
      aether.stop(leavingPlayback: false)
      self.aether = nil
    }
    #if os(tvOS)
      controller.appliesPreferredDisplayCriteriaAutomatically = true
    #endif
    controller.player = player
    let item = AVPlayerItem(asset: AVURLAsset(url: url, options: [AVURLAssetHTTPUserAgentKey: Self.userAgent]))
    item.externalMetadata = Metadata.items(for: record)
    observe(item)
    startPending = record.startSeconds > 0
    player.replaceCurrentItem(with: item)
    chrome.itemChanged(item, chapters: record.chapters) { $0 }
    player.play()
    Metadata.loadArtwork(record.artworkUrl) { [weak item] artwork in
      guard let item, let artwork else { return }
      item.externalMetadata.append(artwork)
    }
  }

  /**
   On Apple TV AetherEngine owns the TV's display switch: it sets the criteria before its item exists, which HDR needs
   on tvOS 26.5 and later (AetherEngine docs/guide.md, tvOS host setup). Metadata goes through the engine, which keeps
   it across its reloads.
   */
  private func loadInEngine(_ record: PlayerItemRecord, url: URL) {
    player.replaceCurrentItem(with: nil)
    #if os(tvOS)
      controller.appliesPreferredDisplayCriteriaAutomatically = false
    #endif
    let aether: AetherPlayback
    do {
      aether = try self.aether ?? AetherPlayback(controller: controller)
    } catch {
      send("onError", ["message": error.localizedDescription])
      return
    }
    self.aether = aether
    aether.onItem = { [weak self] item in self?.engineItem(item) }
    aether.onProgress = { [weak self] position, duration, paused, buffering in
      guard let self, !self.closed else { return }
      self.chrome.progress(position: position, duration: duration)
      self.send("onProgress", ["position": position, "duration": duration, "paused": paused, "buffering": buffering])
    }
    aether.onEnd = { [weak self] in self?.send("onEnd", [:]) }
    aether.onError = { [weak self] message in self?.send("onError", ["message": message]) }
    let metadata = Metadata.items(for: record)
    aether.load(record, url: url, metadata: metadata)
    Metadata.loadArtwork(record.artworkUrl) { [weak aether] artwork in
      guard let aether, let artwork else { return }
      aether.setMetadata(metadata + [artwork])
    }
  }

  /// Each item of the engine (it makes a new one on a reload) gets the chapters and the next episode; the first one
  /// also the text subtitle to start with.
  private func engineItem(_ item: AVPlayerItem) {
    guard let aether else { return }
    // Chapters are times in the film; the engine's item can run on its own timeline (AetherEngine presentationAxisMap).
    let map = aether.engine.presentationAxisMap
    chrome.itemChanged(item, chapters: record.chapters) { map.itemSeconds(forSourceSeconds: $0) ?? $0 }
    observeTrackChoice(item)
    observations = [
      item.observe(\.status) { [weak self] item, _ in
        MainActor.assumeIsolated {
          guard let self, item.status == .readyToPlay else { return }
          self.logPlayback(item)
          self.selectTracks(item, audio: false)
        }
      }
    ]
  }

  func seek(to seconds: Double) {
    if let aether {
      aether.seek(to: seconds)
      return
    }
    player.seek(to: CMTime(seconds: seconds, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
  }

  /// AetherEngine: the picture subtitle with this stream index, -1 for none.
  func selectPictureSubtitle(_ streamIndex: Int) {
    aether?.selectPictureSubtitle(streamIndex)
  }

  func dismiss() {
    controller.dismiss(animated: true) { [weak self] in self?.close() }
  }

  // MARK: Item state

  private func observe(_ item: AVPlayerItem) {
    observeTrackChoice(item)
    observations = [
      item.observe(\.status) { [weak self] item, _ in
        MainActor.assumeIsolated { self?.statusChanged(item) }
      }
    ]
    notifications.forEach(NotificationCenter.default.removeObserver)
    notifications = [
      NotificationCenter.default.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.send("onEnd", [:]) }
      },
      NotificationCenter.default.addObserver(forName: AVPlayerItem.failedToPlayToEndTimeNotification, object: item, queue: .main) { [weak self] note in
        let error = note.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
        MainActor.assumeIsolated { self?.send("onError", ["message": error?.localizedDescription ?? tr("Wiedergabe abgebrochen", "Playback stopped")]) }
      },
    ]
  }

  private func statusChanged(_ item: AVPlayerItem) {
    switch item.status {
    case .readyToPlay:
      logPlayback(item)
      if startPending {
        startPending = false
        seek(to: record.startSeconds)
      }
      selectTracks(item, audio: true)
    case .failed:
      send("onError", ["message": item.error?.localizedDescription ?? tr("Wiedergabe fehlgeschlagen", "Playback failed")])
    default:
      break
    }
  }

  /// The TV's display switch for the log line (Apple TV only; the iPhone's display has no modes to switch).
  private var displaySwitch: String {
    #if os(tvOS)
      let display = controller.view.window?.avDisplayManager
      return "matchContent=\(display?.isDisplayCriteriaMatchingEnabled ?? false) criteria=\(display?.preferredDisplayCriteria != nil) "
        + "switching=\(display?.isDisplayModeSwitchInProgress ?? false)"
    #else
      return ""
    #endif
  }

  /** One line per stream: how Jellyfin delivers it, the player, the video format and whether tvOS may switch the TV's mode. */
  private func logPlayback(_ item: AVPlayerItem) {
    let video = VideoFacts(item)
    let engine = aether?.summary ?? "engine=avplayer"
    log.info("""
      source=\(self.record.source ?? "?", privacy: .public) → play \(self.record.playMethod ?? "?", privacy: .public) reasons=\(self.record.transcodeReasons.joined(separator: ","), privacy: .public) \
      \(engine, privacy: .public) why=\(self.record.playerReason ?? "-", privacy: .public) \
      video=\(video.codec, privacy: .public) \(video.range, privacy: .public) \(video.size, privacy: .public) \
      fps=\(video.frameRate) hdrEligible=\(AVPlayer.eligibleForHDRPlayback) \(self.displaySwitch, privacy: .public)
      """)
  }

  /** The "Technik" tab: the facts of the log line in words, live. */
  private func technicalRows() -> [(String, String)] {
    var rows = [("Player", [record.playsInEngine ? "AetherEngine" : tr("Apple-Player", "Apple player"), record.playerReason].compactMap { $0 }.joined(separator: " · "))]
    rows.append((tr("Datei", "File"), record.source ?? "–"))
    rows.append(("Server", Self.delivery(record)))
    guard let item = controller.player?.currentItem else { return rows }
    let video = VideoFacts(item)
    let picture = "\(video.codec) \(video.range) \(video.size), \(Int(video.frameRate.rounded())) fps"
    #if os(tvOS)
      let display = controller.view.window?.avDisplayManager
      let switched = display?.preferredDisplayCriteria != nil && display?.isDisplayCriteriaMatchingEnabled == true
      rows.append((tr("Am Fernseher", "On the TV"), "\(picture) · \(tr("Bildmodus", "picture mode")) \(switched ? tr("angepasst", "matched") : tr("unverändert", "unchanged"))"))
    #else
      rows.append((tr("Am Display", "On the display"), picture))
    #endif
    let route = AVAudioSession.sharedInstance()
    let output = route.currentRoute.outputs.first?.portName ?? "–"
    let sound = aether.map { "\($0.engine.activeAudioDecoder ?? "–") · \(Self.audioDelivery($0.engine.audioDelivery))" } ?? Self.audioFormat(item)
    rows.append((tr("Ton", "Audio"), "\(sound) → \(output), \(route.maximumOutputNumberOfChannels) \(tr("Kanäle", "channels"))"))
    if let event = item.accessLog()?.events.last {
      let mbit = { (bits: Double) in bits > 0 ? String(format: "%.1f Mbit/s", bits / 1_000_000) : "–" }
      let dropped = event.numberOfDroppedVideoFrames, stalls = event.numberOfStalls
      rows.append(tr(
        ("Laufend", "\(mbit(event.indicatedBitrate)) angesagt, \(mbit(event.observedBitrate)) gemessen · \(dropped) Bilder verloren, \(stalls) Hänger"),
        ("Live", "\(mbit(event.indicatedBitrate)) indicated, \(mbit(event.observedBitrate)) observed · \(dropped) frames dropped, \(stalls) stalls")))
    }
    if let aether { rows.append(("Decoder", "Video \(aether.engine.activeVideoDecoder ?? "–")")) }
    return rows
  }

  private static func delivery(_ record: PlayerItemRecord) -> String {
    if record.playMethod == "DirectPlay" { return tr("Datei direkt, unverändert", "file directly, unchanged") }
    let reasons = record.transcodeReasons
    if !reasons.isEmpty, reasons.allSatisfy({ $0 == "ContainerNotSupported" }) { return tr("packt die Datei um (Remux)", "repackages the file (remux)") }
    let converts = tr("wandelt um", "converts")
    return reasons.isEmpty ? converts : "\(converts): \(reasons.joined(separator: ", "))"
  }

  private static func audioDelivery(_ delivery: AudioDelivery) -> String {
    switch delivery {
    case .streamCopy: tr("unverändert", "unchanged")
    case .bridged: tr("umgewandelt (FLAC oder Dolby Digital Plus)", "converted (FLAC or Dolby Digital Plus)")
    case .decoded: tr("dekodiert", "decoded")
    case .noAudioInSource: tr("kein Ton in der Datei", "no audio in the file")
    case .droppedNoPipeline: tr("ohne Ton (nicht dekodierbar)", "no audio (not decodable)")
    default: tr("von AVPlayer", "by AVPlayer")
    }
  }

  private static func audioFormat(_ item: AVPlayerItem) -> String {
    let audio = item.tracks.compactMap(\.assetTrack).first { $0.mediaType == .audio }
    guard let format = (audio?.formatDescriptions as? [CMFormatDescription])?.first else { return "–" }
    let channels = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee.mChannelsPerFrame ?? 0
    return "\(fourCC(CMFormatDescriptionGetMediaSubType(format))) \(channels) \(tr("Kanäle", "channels"))"
  }

  fileprivate static func fourCC(_ code: FourCharCode) -> String {
    String(bytes: [24, 16, 8, 0].map { UInt8((code >> $0) & 0xFF) }, encoding: .ascii) ?? "?"
  }

  /**
   Starts with the tracks remembered for the series; afterwards the info panel is in charge. AetherEngine gets its
   audio track with the load, and a picture subtitle leaves the system's subtitles off.
   */
  private func selectTracks(_ item: AVPlayerItem, audio: Bool) {
    let record = record
    let pictureSubtitle = record.playsInEngine && record.subtitleStreamIndex >= 0
    Task { @MainActor in
      if let language = record.subtitleLanguage, let group = try? await item.asset.loadMediaSelectionGroup(for: .legible) {
        item.select(language.isEmpty || pictureSubtitle ? nil : Self.option(in: group, language: language), in: group)
      }
      if audio, let language = record.audioLanguage, let group = try? await item.asset.loadMediaSelectionGroup(for: .audible),
        let option = Self.option(in: group, language: language)
      {
        item.select(option, in: group)
      }
      knownSelection = await Self.selection(of: item)
    }
  }

  /**
   iOS has no delegate call for a track picked in the player's menu (AVPlayerViewController.h, didSelectMediaSelectionOption
   is tvOS only), so the item's selection notification tells it. Only changes after the start selection (selectTracks)
   count, so the tracks the app chose itself are not remembered as the viewer's.
   */
  private func observeTrackChoice(_ item: AVPlayerItem) {
    #if os(iOS)
      selectionObserver.map(NotificationCenter.default.removeObserver)
      knownSelection = nil
      selectionObserver = NotificationCenter.default.addObserver(
        forName: AVPlayerItem.mediaSelectionDidChangeNotification, object: item, queue: .main
      ) { [weak self] _ in
        MainActor.assumeIsolated { self?.selectionChanged(item) }
      }
    #endif
  }

  private func selectionChanged(_ item: AVPlayerItem) {
    Task { @MainActor in
      guard let known = knownSelection else { return }
      let current = await Self.selection(of: item)
      knownSelection = current
      for (characteristic, option) in current where known[characteristic] != option {
        tracksPicked(audio: characteristic == .audible, option: option)
      }
    }
  }

  private static func selection(of item: AVPlayerItem) async -> [AVMediaCharacteristic: AVMediaSelectionOption?] {
    var selection: [AVMediaCharacteristic: AVMediaSelectionOption?] = [:]
    for characteristic in [AVMediaCharacteristic.audible, .legible] {
      guard let group = try? await item.asset.loadMediaSelectionGroup(for: characteristic) else { continue }
      selection[characteristic] = item.currentMediaSelection.selectedMediaOption(in: group)
    }
    return selection
  }

  /// A track the viewer picked in the system's menu: a text subtitle replaces a picture subtitle, and JavaScript
  /// remembers the choice for the series.
  private func tracksPicked(audio: Bool, option: AVMediaSelectionOption?) {
    let language = option?.extendedLanguageTag ?? option?.locale?.language.languageCode?.identifier
    if !audio, option != nil { aether?.textSubtitleSelected() }
    send("onTracks", ["kind": audio ? "audio" : "subtitle", "language": language, "off": option == nil])
  }

  private static func option(in group: AVMediaSelectionGroup, language: String) -> AVMediaSelectionOption? {
    AVMediaSelectionGroup.mediaSelectionOptions(from: group.options, filteredAndSortedAccordingToPreferredLanguages: [language]).first
  }

  private func reportProgress() {
    guard let item = player.currentItem, !closed else { return }
    let duration = item.duration.seconds
    chrome.progress(position: player.currentTime().seconds, duration: duration.isFinite ? duration : nil)
    send("onProgress", [
      "position": player.currentTime().seconds,
      "duration": duration.isFinite ? duration : nil,
      "paused": player.timeControlStatus == .paused,
      "buffering": player.timeControlStatus == .waitingToPlayAtSpecifiedRate,
    ])
  }

  private func close() {
    guard !closed else { return }
    closed = true
    let position = aether?.position ?? player.currentTime().seconds
    aether?.stop(leavingPlayback: true)
    aether = nil
    player.pause()
    if let timeObserver { player.removeTimeObserver(timeObserver) }
    notifications.forEach(NotificationCenter.default.removeObserver)
    selectionObserver.map(NotificationCenter.default.removeObserver)
    observations = []
    player.replaceCurrentItem(with: nil)
    send("onClose", ["position": position.isFinite ? position : nil])
  }

  // MARK: AVPlayerViewControllerDelegate

  #if os(tvOS)
    nonisolated func playerViewControllerDidEndDismissalTransition(_ playerViewController: AVPlayerViewController) {
      MainActor.assumeIsolated { close() }
    }

    nonisolated func playerViewController(
      _ playerViewController: AVPlayerViewController,
      didSelect mediaSelectionOption: AVMediaSelectionOption?,
      in mediaSelectionGroup: AVMediaSelectionGroup
    ) {
      let audio = mediaSelectionGroup.options.contains { $0.mediaType == .audio }
      MainActor.assumeIsolated { tracksPicked(audio: audio, option: mediaSelectionOption) }
    }

    nonisolated func playerViewController(_ playerViewController: AVPlayerViewController, shouldPresent proposal: AVContentProposal) -> Bool {
      MainActor.assumeIsolated { chrome.presentProposal() }
      return true
    }

    nonisolated func playerViewController(_ playerViewController: AVPlayerViewController, didAccept proposal: AVContentProposal) {
      MainActor.assumeIsolated { send("onNext", [:]) }
    }
  #else
    /// The player's close button ends full screen; a cancelled swipe keeps it.
    nonisolated func playerViewController(
      _ playerViewController: AVPlayerViewController,
      willEndFullScreenPresentationWithAnimationCoordinator coordinator: UIViewControllerTransitionCoordinator
    ) {
      MainActor.assumeIsolated {
        coordinator.animate(alongsideTransition: nil) { [weak self] context in
          guard !context.isCancelled else { return }
          MainActor.assumeIsolated { self?.close() }
        }
      }
    }
  #endif
}

/// The video as it reaches the player: codec (sample entry), dynamic range from the format description, size, rate.
private struct VideoFacts {
  let codec: String
  let range: String
  let size: String
  let frameRate: Float

  @MainActor
  init(_ item: AVPlayerItem) {
    let video = item.tracks.compactMap(\.assetTrack).first { $0.mediaType == .video }
    let format = (video?.formatDescriptions as? [CMFormatDescription])?.first
    codec = format.map { PlayerSession.fourCC(CMFormatDescriptionGetMediaSubType($0)) } ?? "?"
    let transfer = format.flatMap { CMFormatDescriptionGetExtension($0, extensionKey: kCMFormatDescriptionExtension_TransferFunction) as? String }
    range = switch (codec, transfer) {
    case ("dvh1", _), ("dvhe", _): "Dolby Vision"
    case (_, String(kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ)): "HDR10"
    case (_, String(kCMFormatDescriptionTransferFunction_ITU_R_2100_HLG)): "HLG"
    default: "SDR"
    }
    size = "\(Int(item.presentationSize.width))x\(Int(item.presentationSize.height))"
    frameRate = video?.nominalFrameRate ?? 0
  }
}
