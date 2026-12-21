#if os(iOS)
import AVKit
import UIKit

/**
 iPhone: AVKit offers none of Apple TV's hooks here (contextual actions, transport bar menus, info tabs, content
 proposals, chapter markers are API_UNAVAILABLE(ios)), so the app adds its own controls. Speeds, audio and text
 subtitles stay in Apple's own menus.
 - They sit in a layer over the whole player that lets every other touch through. Not in contentOverlayView: on the
   iPhone that is only the video's rectangle (a strip in portrait) and lies under Apple's controls, so its buttons got
   no taps (device test 2026-12-17).
 - Bottom right, above Apple's speed button (free in portrait and landscape): the menu button, a clear glass circle
   like Apple's, with the app's menus (quality, player, picture subtitles), chapters and "Technik"; to its left the
   skip button and the next episode while they apply.
 - iOS reports no change of Apple's controls, so the menu button follows the same rules: a tap on the picture shows
   or hides it, and it hides after a few seconds unless playback is paused.
 */
@MainActor
final class PhoneChrome: PlayerChrome {
  private let controller: AVPlayerViewController
  private let send: SendEvent
  private let technicalRows: () -> [(String, String)]
  private let seek: (Double) -> Void
  private let overlay = PassThroughView()
  private let skipButton = UIButton(configuration: .filled())
  private let menuButton = MenuButton(configuration: .clearGlass())
  private let upNextCard = UpNextCard()
  private var chapters: [ChapterRecord] = []
  /// Hidden by "Abspann ansehen" until the next item.
  private var upNextDeclined = false
  private var hideMenuButton: Timer?
  private let tap = UITapGestureRecognizer()
  private let tapDelegate = PictureTapDelegate()

  init(
    controller: AVPlayerViewController,
    send: @escaping SendEvent,
    technicalRows: @escaping () -> [(String, String)],
    seek: @escaping (Double) -> Void
  ) {
    self.controller = controller
    self.send = send
    self.technicalRows = technicalRows
    self.seek = seek
    // The next episode is offered over the last frame instead of leaving the player.
    controller.exitsFullScreenWhenPlaybackEnds = false
    layout()
    tap.cancelsTouchesInView = false
    tap.delegate = tapDelegate
    tap.addTarget(self, action: #selector(pictureTapped))
    controller.view.addGestureRecognizer(tap)
    skipButton.addAction(UIAction { [weak self] _ in
      guard let skip = self?.skip else { return }
      self?.send("onSkip", ["id": skip.id])
    }, for: .primaryActionTriggered)
    upNextCard.onPlay = { [weak self] in self?.send("onNext", [:]) }
    upNextCard.onDecline = { [weak self] in
      self?.upNextDeclined = true
      self?.upNextCard.hide()
    }
    updateMenu()
  }

  var skip: SkipRecord? {
    didSet {
      skipButton.configuration?.title = skip?.title
      skipButton.accessibilityLabel = skip?.title
      UIView.animate(withDuration: 0.25) { self.skipButton.alpha = self.skip == nil ? 0 : 1 }
      skipButton.isUserInteractionEnabled = skip != nil
    }
  }

  var menus: [MenuRecord] = [] {
    didSet { updateMenu() }
  }

  var upNext: UpNextRecord? {
    didSet {
      if upNext == nil { upNextCard.hide() }
    }
  }

  func itemChanged(_ item: AVPlayerItem, chapters: [ChapterRecord], time: @escaping (Double) -> Double) {
    // AVKit builds its controls lazily; the layer stays on top of them.
    controller.view.bringSubviewToFront(overlay)
    self.chapters = chapters
    upNextDeclined = false
    upNextCard.hide()
    updateMenu()
  }

  /// The card appears at the credits (or near the end) and starts its countdown then, like on Apple TV.
  func progress(position: Double, duration: Double?) {
    guard let upNext, !upNextDeclined, !upNextCard.isShown else { return }
    let lead = max(upNext.autoPlaySeconds ?? 0, 10)
    guard let start = upNext.transitionSeconds ?? duration.map({ $0 - lead }), position >= start else { return }
    upNextCard.show(upNext)
  }

  // MARK: Menu button visibility

  @objc private func pictureTapped() {
    setMenuButton(visible: menuButton.alpha < 0.5)
  }

  private func setMenuButton(visible: Bool) {
    hideMenuButton?.invalidate()
    UIView.animate(withDuration: 0.25) { self.menuButton.alpha = visible ? 1 : 0 }
    menuButton.isUserInteractionEnabled = visible
    guard visible else { return }
    hideMenuButton = Timer.scheduledTimer(withTimeInterval: 4, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated {
        guard let self, self.controller.player?.timeControlStatus != .paused, !self.menuOpen else { return }
        self.setMenuButton(visible: false)
      }
    }
  }

  /// While the menu is open the button stays.
  private var menuOpen = false

  // MARK: Views

  private func layout() {
    let content: UIView = controller.view
    overlay.translatesAutoresizingMaskIntoConstraints = false
    content.addSubview(overlay)

    skipButton.configuration?.cornerStyle = .capsule
    skipButton.configuration?.baseBackgroundColor = .white
    skipButton.configuration?.baseForegroundColor = .black
    skipButton.alpha = 0
    skipButton.isUserInteractionEnabled = false

    menuButton.configuration?.image = UIImage(systemName: "slider.horizontal.3")
    menuButton.configuration?.cornerStyle = .capsule
    menuButton.configuration?.baseForegroundColor = .white
    menuButton.showsMenuAsPrimaryAction = true
    // A menu opening upwards from the bottom would list its items (and chapters) in reverse.
    menuButton.preferredMenuElementOrder = .fixed
    menuButton.accessibilityLabel = tr("Mehr", "More")
    menuButton.alpha = 0
    menuButton.isUserInteractionEnabled = false
    menuButton.addAction(UIAction { [weak self] _ in self?.menuOpen = true }, for: .menuActionTriggered)
    menuButton.onMenuEnd = { [weak self] in self?.menuOpen = false }

    for view in [skipButton, menuButton, upNextCard] {
      view.translatesAutoresizingMaskIntoConstraints = false
      overlay.addSubview(view)
    }
    let safe = overlay.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      overlay.topAnchor.constraint(equalTo: content.topAnchor),
      overlay.bottomAnchor.constraint(equalTo: content.bottomAnchor),
      overlay.leadingAnchor.constraint(equalTo: content.leadingAnchor),
      overlay.trailingAnchor.constraint(equalTo: content.trailingAnchor),
      // Above Apple's speed button (bottom right, over the scrubbing bar).
      menuButton.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -20),
      menuButton.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -100),
      menuButton.widthAnchor.constraint(equalToConstant: 44),
      menuButton.heightAnchor.constraint(equalToConstant: 44),
      skipButton.trailingAnchor.constraint(equalTo: menuButton.leadingAnchor, constant: -12),
      skipButton.centerYAnchor.constraint(equalTo: menuButton.centerYAnchor),
      skipButton.heightAnchor.constraint(equalToConstant: 44),
      upNextCard.trailingAnchor.constraint(equalTo: menuButton.leadingAnchor, constant: -12),
      upNextCard.bottomAnchor.constraint(equalTo: menuButton.bottomAnchor),
      upNextCard.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 20),
      upNextCard.widthAnchor.constraint(lessThanOrEqualToConstant: 420),
    ])
  }

  /// The app's menus as submenus (single choice, like on Apple TV), then chapters and "Technik".
  private func updateMenu() {
    var items: [UIMenuElement] = menus.map { menu in
      UIMenu(
        title: menu.title,
        image: menu.symbol.flatMap { UIImage(systemName: $0) },
        options: .singleSelection,
        children: menu.options.map { option in
          UIAction(title: option.title, state: option.selected ? .on : .off) { [weak self] _ in
            self?.send("onMenu", ["menu": menu.id, "option": option.id])
          }
        }
      )
    }
    if !chapters.isEmpty {
      items.append(UIMenu(title: tr("Kapitel", "Chapters"), image: UIImage(systemName: "list.bullet"), children: chapters.map { chapter in
        UIAction(title: chapter.title, subtitle: Self.clock(chapter.startSeconds)) { [weak self] _ in self?.seek(chapter.startSeconds) }
      }))
    }
    items.append(UIAction(title: tr("Technik", "Tech info"), image: UIImage(systemName: "info.circle")) { [weak self] _ in self?.showTechnik() })
    menuButton.menu = UIMenu(children: items)
  }


  private func showTechnik() {
    let sheet = UINavigationController(rootViewController: TechInfoViewController(rows: technicalRows))
    sheet.sheetPresentationController?.detents = [.medium(), .large()]
    sheet.sheetPresentationController?.prefersGrabberVisible = true
    controller.present(sheet, animated: true)
  }

  private static func clock(_ seconds: Double) -> String {
    let total = Int(seconds)
    let (hours, minutes, rest) = (total / 3600, total / 60 % 60, total % 60)
    return hours > 0 ? String(format: "%d:%02d:%02d", hours, minutes, rest) : String(format: "%d:%02d", minutes, rest)
  }
}

/// Tells when its menu closes (the button is the delegate of its own context menu interaction).
private final class MenuButton: UIButton {
  var onMenuEnd: (() -> Void)?

  override func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willEndFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
    onMenuEnd?()
  }
}

/// Taps on the picture, not on a control (Apple's buttons and sliders, or ours): those toggle Apple's controls.
private final class PictureTapDelegate: NSObject, UIGestureRecognizerDelegate {
  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    var view = touch.view
    while let current = view {
      if current is UIControl { return false }
      view = current.superview
    }
    return true
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    true
  }
}

/// Lets touches through to Apple's player (tap for controls, double tap to zoom, swipe to close) except on own controls.
private final class PassThroughView: UIView {
  override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
    subviews.contains { view in
      !view.isHidden && view.alpha > 0.01 && view.isUserInteractionEnabled && view.frame.contains(point)
    }
  }
}

/// The next episode over the end of the current one: picture, title, countdown, play and "Abspann ansehen".
@MainActor
private final class UpNextCard: UIVisualEffectView {
  var onPlay: (() -> Void)?
  var onDecline: (() -> Void)?
  private(set) var isShown = false
  private let preview = UIImageView()
  private let title = UILabel()
  private let detail = UILabel()
  private let countdown = UILabel()
  private var timer: Timer?
  private var deadline: Date?

  init() {
    super.init(effect: UIBlurEffect(style: .systemThinMaterialDark))
    layer.cornerRadius = 16
    clipsToBounds = true
    alpha = 0
    isUserInteractionEnabled = false

    let caption = Self.label(style: .caption1, color: .secondaryLabel)
    caption.text = tr("Nächste Folge", "Next episode")
    title.font = .preferredFont(forTextStyle: .headline)
    title.textColor = .label
    title.numberOfLines = 2
    detail.font = .preferredFont(forTextStyle: .subheadline)
    detail.textColor = .secondaryLabel
    detail.numberOfLines = 2
    countdown.font = .preferredFont(forTextStyle: .caption1)
    countdown.textColor = .secondaryLabel
    preview.contentMode = .scaleAspectFill
    preview.clipsToBounds = true
    preview.layer.cornerRadius = 8

    let play = UIButton(configuration: .filled())
    play.configuration?.title = tr("Abspielen", "Play")
    play.configuration?.image = UIImage(systemName: "play.fill")
    play.configuration?.imagePadding = 6
    play.configuration?.cornerStyle = .capsule
    play.addAction(UIAction { [weak self] _ in self?.onPlay?() }, for: .primaryActionTriggered)
    let decline = UIButton(configuration: .gray())
    decline.configuration?.title = tr("Abspann ansehen", "Watch credits")
    decline.configuration?.cornerStyle = .capsule
    decline.addAction(UIAction { [weak self] _ in self?.onDecline?() }, for: .primaryActionTriggered)

    let text = UIStackView(arrangedSubviews: [caption, title, detail, countdown])
    text.axis = .vertical
    text.spacing = 2
    let top = UIStackView(arrangedSubviews: [preview, text])
    top.spacing = 12
    top.alignment = .center
    let buttons = UIStackView(arrangedSubviews: [play, decline])
    buttons.spacing = 8
    let stack = UIStackView(arrangedSubviews: [top, buttons])
    stack.axis = .vertical
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    contentView.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12),
      stack.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -12),
      stack.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12),
      stack.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -12),
      preview.widthAnchor.constraint(equalToConstant: 128),
      preview.heightAnchor.constraint(equalTo: preview.widthAnchor, multiplier: 9.0 / 16.0),
    ])
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("not used") }

  func show(_ upNext: UpNextRecord) {
    isShown = true
    title.text = upNext.title
    detail.text = upNext.subtitle
    detail.isHidden = upNext.subtitle == nil
    preview.image = nil
    preview.isHidden = upNext.artworkUrl == nil
    Metadata.loadImage(upNext.artworkUrl) { [weak self] image in self?.preview.image = image }
    // Counts from when the card appears, like the countdown on Apple TV.
    deadline = upNext.autoPlaySeconds.map { Date(timeIntervalSinceNow: $0) }
    updateCountdown()
    timer?.invalidate()
    if deadline != nil {
      timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
        MainActor.assumeIsolated { self?.updateCountdown() }
      }
    }
    isUserInteractionEnabled = true
    UIView.animate(withDuration: 0.3) { self.alpha = 1 }
  }

  func hide() {
    isShown = false
    timer?.invalidate()
    timer = nil
    isUserInteractionEnabled = false
    UIView.animate(withDuration: 0.25) { self.alpha = 0 }
  }

  private func updateCountdown() {
    guard let deadline else {
      countdown.isHidden = true
      return
    }
    let seconds = max(0, Int(deadline.timeIntervalSinceNow.rounded(.up)))
    countdown.isHidden = false
    countdown.text = "Startet in \(seconds) s"
    if seconds == 0 {
      hide()
      onPlay?()
    }
  }

  private static func label(style: UIFont.TextStyle, color: UIColor) -> UILabel {
    let label = UILabel()
    label.font = .preferredFont(forTextStyle: style)
    label.textColor = color
    return label
  }
}
#endif
