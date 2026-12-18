import ExpoModulesCore
import SDWebImage
import UIKit

/// The image of a card. tvOS lifts it, tilts it with the touch surface and draws its highlight when an ancestor (the
/// React card) has the focus (`adjustsImageWhenAncestorFocused`). React children, such as badges and progress bars,
/// sit in the overlay that floats with the image.
final class TvArtworkView: ExpoView {
  private let imageView = UIImageView()
  private var loaded: UIImage?
  /// What `imageView.image` was drawn from, so layout passes do not draw it again.
  private var rendered: (image: UIImage, size: CGSize, radius: Double)?
  private var operation: SDWebImageCombinedOperation?
  let onError = EventDispatcher()

  var source: URL? {
    didSet {
      guard source != oldValue else { return }
      load()
    }
  }

  var cornerRadius: Double = 0 {
    didSet { render() }
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    imageView.adjustsImageWhenAncestorFocused = true
    // The focus shadow and highlight follow the rounded corners of the image.
    imageView.masksFocusEffectToContents = true
    imageView.frame = bounds
    imageView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(imageView)
  }

  override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    imageView.overlayContentView.insertSubview(childComponentView, at: index)
  }

  override func unmountChildComponentView(_ childComponentView: UIView, index: Int) {
    childComponentView.removeFromSuperview()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    render()
  }

  private func load() {
    operation?.cancel()
    loaded = nil
    rendered = nil
    imageView.image = nil
    guard let source else { return }
    operation = SDWebImageManager.shared.loadImage(with: source, options: [], progress: nil) { [weak self] image, _, error, _, _, url in
      guard let self, url == self.source else { return }
      if let image {
        self.loaded = image
        self.render()
      } else {
        self.onError(["message": error?.localizedDescription ?? ""])
      }
    }
  }

  /// The image filled into the view's size with its corners rounded: the image view needs the same aspect ratio
  /// as its image for the masked focus effect.
  private func render() {
    guard let loaded, bounds.width > 0, bounds.height > 0 else { return }
    let size = bounds.size
    if let rendered, rendered.image === loaded, rendered.size == size, rendered.radius == cornerRadius { return }
    rendered = (loaded, size, cornerRadius)
    let scale = max(size.width / loaded.size.width, size.height / loaded.size.height)
    let drawn = CGSize(width: loaded.size.width * scale, height: loaded.size.height * scale)
    let origin = CGPoint(x: (size.width - drawn.width) / 2, y: (size.height - drawn.height) / 2)
    let radius = min(cornerRadius, Double(min(size.width, size.height)) / 2)
    imageView.image = UIGraphicsImageRenderer(size: size).image { _ in
      UIBezierPath(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: radius).addClip()
      loaded.draw(in: CGRect(origin: origin, size: drawn))
    }
  }
}
