import ExpoModulesCore

/// What to play and how the player shows it. Times are in seconds.
struct PlayerItemRecord: Record {
  @Field var url: URL? = nil
  @Field var startSeconds: Double = 0
  @Field var title: String = ""
  /// Second line in the info panel, for example "S1:F2 · Halbe Loop".
  @Field var subtitle: String? = nil
  @Field var overview: String? = nil
  @Field var artworkUrl: URL? = nil
  @Field var genre: String? = nil
  @Field var contentRating: String? = nil
  @Field var chapters: [ChapterRecord] = []
  /// Subtitle language to select at the start (ISO 639 code), "" for off, nil for the system choice.
  @Field var subtitleLanguage: String? = nil
  @Field var audioLanguage: String? = nil
  /// How Jellyfin delivers it (DirectPlay, Remux, Transcode) and why it converts, for the playback log.
  @Field var playMethod: String? = nil
  @Field var transcodeReasons: [String] = []
  /// The file on the server, e.g. "mkv hevc/hev1 3840x1604 HDR10 62 Mbit/s, truehd 7.1".
  @Field var source: String? = nil
  /// "aether": AetherEngine plays the file under the same player UI (AetherPlayback); otherwise Apple's player.
  @Field var player: String = "avplayer"
  /// Why this player, for the playback log and the info panel.
  @Field var playerReason: String? = nil
  /// AetherEngine: sent with every request to the server (Authorization; the URL carries no token).
  @Field var headers: [String: String] = [:]
  /// AetherEngine: the container's stream indexes to start with; a picture subtitle, -1 for none.
  @Field var audioStreamIndex: Int? = nil
  @Field var subtitleStreamIndex: Int = -1
  /// AetherEngine: subtitle files next to the film; they join the system's subtitle menu.
  @Field var subtitleFiles: [SubtitleFileRecord] = []
  /// AetherEngine: DTS and TrueHD as FLAC (true) or Dolby Digital Plus 5.1.
  @Field var losslessAudio: Bool = true
  /// Shown for a few seconds once it plays, e.g. after a fallback to Apple's player.
  @Field var notice: String? = nil

  var playsInEngine: Bool { player == "aether" }
}

struct SubtitleFileRecord: Record {
  @Field var url: URL? = nil
  @Field var label: String = ""
  @Field var language: String? = nil
}

struct ChapterRecord: Record {
  @Field var title: String = ""
  @Field var startSeconds: Double = 0
}

/// A menu in the transport bar (Audio, Version, Qualität); picking an option sends onMenu.
struct MenuRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  /// SF Symbol name.
  @Field var symbol: String? = nil
  @Field var options: [MenuOptionRecord] = []
}

struct MenuOptionRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var selected: Bool = false
}

/// A contextual button, for example "Intro überspringen"; pressing it sends onSkip.
struct SkipRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
}

/// The next episode, offered with the system's content proposal near the end.
struct UpNextRecord: Record {
  @Field var title: String = ""
  @Field var subtitle: String? = nil
  @Field var artworkUrl: URL? = nil
  /// Where the proposal appears (start of the credits); nil for the end.
  @Field var transitionSeconds: Double? = nil
  /// Seconds until the next episode starts by itself; nil when it waits for the user.
  @Field var autoPlaySeconds: Double? = nil
}
