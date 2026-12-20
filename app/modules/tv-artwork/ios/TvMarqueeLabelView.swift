import ExpoModulesCore
import UIKit

/// The title under a card. One line; while an ancestor (the React card) has the focus, tvOS scrolls a title that does
/// not fit (`enablesMarqueeWhenAncestorFocused`), as in Apple's apps.
final class TvMarqueeLabelView: ExpoView {
  private let label = UILabel()

  var text = "" {
    didSet { label.text = text }
  }

  var color: UIColor? {
    didSet { label.textColor = color }
  }

  /// The family of the app's embedded font, with its medium weight.
  var fontFamily = "" {
    didSet { updateFont() }
  }

  var fontSize: Double = 17 {
    didSet { updateFont() }
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    label.enablesMarqueeWhenAncestorFocused = true
    label.numberOfLines = 1
    label.frame = bounds
    label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(label)
  }

  private func updateFont() {
    let descriptor = UIFontDescriptor(fontAttributes: [
      .family: fontFamily,
      .traits: [UIFontDescriptor.TraitKey.weight: UIFont.Weight.medium],
    ])
    label.font = UIFont(descriptor: descriptor, size: fontSize)
  }
}
