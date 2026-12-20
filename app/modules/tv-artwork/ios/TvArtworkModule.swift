import ExpoModulesCore

/// Card artwork that floats like the system's when its card has the focus (TvArtworkView), and the card's title that
/// scrolls when it does not fit (TvMarqueeLabelView).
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

    View(TvMarqueeLabelView.self) {
      Prop("text") { (view: TvMarqueeLabelView, text: String?) in
        view.text = text ?? ""
      }

      Prop("color") { (view: TvMarqueeLabelView, color: UIColor?) in
        view.color = color
      }

      Prop("fontFamily") { (view: TvMarqueeLabelView, family: String?) in
        view.fontFamily = family ?? ""
      }

      Prop("fontSize") { (view: TvMarqueeLabelView, size: Double?) in
        view.fontSize = size ?? 17
      }
    }
  }
}
