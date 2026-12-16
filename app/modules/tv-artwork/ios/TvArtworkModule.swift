import ExpoModulesCore

/// Card artwork that floats like the system's when its card has the focus; see TvArtworkView.
public final class TvArtworkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TvArtwork")

    View(TvArtworkView.self) {
      Events("onError")

      Prop("source") { (view: TvArtworkView, source: URL?) in
        view.source = source
      }

      Prop("cornerRadius") { (view: TvArtworkView, radius: Double?) in
        view.cornerRadius = radius ?? 0
      }
    }
  }
}
