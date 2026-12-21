import AVKit
import ExpoModulesCore

final class NoPresenterException: Exception, @unchecked Sendable {
  override var reason: String { tr("Kein Bildschirm zum Anzeigen des Players", "No screen to show the player on") }
}

/// Apple's player for Apple TV, see PlayerSession. JavaScript drives it with these functions and events.
public final class ApplePlayerModule: Module {
  private var session: PlayerSession?

  public func definition() -> ModuleDefinition {
    Name("ApplePlayer")

    Events("onProgress", "onEnd", "onClose", "onError", "onMenu", "onSkip", "onNext", "onTracks")

    /// Whether the TV shows HDR right now (also false when it is switched to SDR in the settings).
    Function("isHdrEligible") { AVPlayer.eligibleForHDRPlayback }
    // Pixel height of the screen the app shows on (Apple TV: the TV's current output mode), for the default quality profile.
    AsyncFunction("screenPixelHeight") { () -> Double in
      let screen = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.screen }.first
      return Double(screen?.nativeBounds.height ?? 0)
    }.runOnQueue(.main)

    /// The User-Agent of the player's requests (PlayerSession.userAgent).
    Constant("userAgent") { PlayerSession.userAgent }

    AsyncFunction("present") { [weak self] (record: PlayerItemRecord) in
      try MainActor.assumeIsolated {
        guard let self else { return }
        if let session = self.session, session.isActive {
          session.upNext = nil
          session.skip = nil
          session.load(record)
          return
        }
        guard let presenter = self.appContext?.utilities?.currentViewController() else { throw NoPresenterException() }
        let session = PlayerSession { [weak self] name, body in self?.sendEvent(name, body) }
        self.session = session
        session.present(record, from: presenter)
      }
    }.runOnQueue(.main)

    AsyncFunction("load") { (record: PlayerItemRecord) in
      MainActor.assumeIsolated { self.session?.load(record) }
    }.runOnQueue(.main)

    AsyncFunction("setMenus") { (menus: [MenuRecord]) in
      MainActor.assumeIsolated { self.session?.menus = menus }
    }.runOnQueue(.main)

    AsyncFunction("setSkip") { (skip: SkipRecord?) in
      MainActor.assumeIsolated { self.session?.skip = skip }
    }.runOnQueue(.main)

    AsyncFunction("setUpNext") { (upNext: UpNextRecord?) in
      MainActor.assumeIsolated { self.session?.upNext = upNext }
    }.runOnQueue(.main)

    AsyncFunction("selectSubtitle") { (streamIndex: Int) in
      MainActor.assumeIsolated { self.session?.selectPictureSubtitle(streamIndex) }
    }.runOnQueue(.main)

    AsyncFunction("seek") { (seconds: Double) in
      MainActor.assumeIsolated { self.session?.seek(to: seconds) }
    }.runOnQueue(.main)

    AsyncFunction("dismiss") {
      MainActor.assumeIsolated { self.session?.dismiss() }
    }.runOnQueue(.main)
  }
}
