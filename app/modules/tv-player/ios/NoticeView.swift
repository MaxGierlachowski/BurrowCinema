import UIKit

/// A short message over the picture, e.g. that playback went on in Apple's player; it fades out by itself.
@MainActor
final class NoticeView {
  private let label = PaddedLabel()
  private var hide: DispatchWorkItem?

  init() {
    label.font = .preferredFont(forTextStyle: .callout)
    label.textColor = .white
    label.backgroundColor = UIColor.black.withAlphaComponent(0.7)
    label.layer.cornerRadius = 16
    label.layer.masksToBounds = true
    label.numberOfLines = 2
    label.alpha = 0
  }

  func show(_ text: String?, in overlay: UIView?, seconds: Double = 6) {
    guard let text, let overlay else { return }
    label.text = text
    if label.superview !== overlay {
      overlay.addSubview(label)
      label.translatesAutoresizingMaskIntoConstraints = false
      NSLayoutConstraint.activate([
        label.topAnchor.constraint(equalTo: overlay.safeAreaLayoutGuide.topAnchor),
        label.trailingAnchor.constraint(equalTo: overlay.safeAreaLayoutGuide.trailingAnchor),
        label.widthAnchor.constraint(lessThanOrEqualTo: overlay.widthAnchor, multiplier: 0.4),
      ])
    }
    UIView.animate(withDuration: 0.3) { self.label.alpha = 1 }
    hide?.cancel()
    let work = DispatchWorkItem { [weak self] in
      UIView.animate(withDuration: 0.5) { self?.label.alpha = 0 }
    }
    hide = work
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work)
  }
}

private final class PaddedLabel: UILabel {
  private let insets = UIEdgeInsets(top: 16, left: 24, bottom: 16, right: 24)

  override func drawText(in rect: CGRect) {
    super.drawText(in: rect.inset(by: insets))
  }

  override var intrinsicContentSize: CGSize {
    let size = super.intrinsicContentSize
    return CGSize(width: size.width + insets.left + insets.right, height: size.height + insets.top + insets.bottom)
  }
}
