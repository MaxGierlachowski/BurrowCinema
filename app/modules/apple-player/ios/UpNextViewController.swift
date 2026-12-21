#if os(tvOS)
import AVKit
import UIKit

/**
 The next episode near the end, like in the Apple TV app: the running video shrinks to the top right, the next
 episode with its picture and two buttons takes the rest. The system starts it when the countdown runs out; like
 on the phone, the countdown (Einstellungen, Countdown bis zur nächsten Folge) starts when the card appears.
 */
final class UpNextViewController: AVContentProposalViewController {
  private let subtitle: String?
  private let autoPlaySeconds: Double?
  private let countdown = UILabel()
  private let playButton = UIButton(configuration: .filled())
  private var timer: Timer?

  init(subtitle: String?, autoPlaySeconds: Double?) {
    self.subtitle = subtitle
    self.autoPlaySeconds = autoPlaySeconds
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override var preferredPlayerViewFrame: CGRect {
    let width = view.bounds.width * 0.42
    return CGRect(x: view.bounds.width - width - 90, y: 60, width: width, height: width * 9 / 16)
  }

  override var preferredFocusEnvironments: [UIFocusEnvironment] { [playButton] }

  override func viewDidLoad() {
    super.viewDidLoad()
    let proposal = contentProposal

    let caption = label(tr("Nächste Folge", "Next episode"), style: .headline, color: .secondaryLabel)
    let title = label(proposal?.title ?? "", style: .title2, color: .label)
    let detail = label(subtitle ?? "", style: .body, color: .secondaryLabel)
    countdown.font = .preferredFont(forTextStyle: .callout)
    countdown.textColor = .secondaryLabel

    let preview = UIImageView(image: proposal?.previewImage)
    preview.contentMode = .scaleAspectFill
    preview.clipsToBounds = true
    preview.layer.cornerRadius = 12
    preview.isHidden = proposal?.previewImage == nil

    playButton.configuration?.title = tr("Jetzt abspielen", "Play now")
    playButton.configuration?.image = UIImage(systemName: "play.fill")
    playButton.configuration?.imagePadding = 12
    playButton.addAction(UIAction { [weak self] _ in self?.dismissContentProposal(for: .accept, animated: true) }, for: .primaryActionTriggered)
    let creditsButton = UIButton(configuration: .gray())
    creditsButton.configuration?.title = tr("Abspann ansehen", "Watch credits")
    creditsButton.addAction(UIAction { [weak self] _ in self?.dismissContentProposal(for: .defer, animated: true) }, for: .primaryActionTriggered)

    let buttons = UIStackView(arrangedSubviews: [playButton, creditsButton])
    buttons.spacing = 24
    let text = UIStackView(arrangedSubviews: [caption, title, detail, countdown, buttons])
    text.axis = .vertical
    text.alignment = .leading
    text.spacing = 16
    text.setCustomSpacing(40, after: countdown)
    let content = UIStackView(arrangedSubviews: [preview, text])
    content.spacing = 40
    content.alignment = .center
    content.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(content)
    NSLayoutConstraint.activate([
      content.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
      content.trailingAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.trailingAnchor),
      content.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -40),
      preview.widthAnchor.constraint(equalToConstant: 420),
      preview.heightAnchor.constraint(equalTo: preview.widthAnchor, multiplier: 9.0 / 16.0),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    // The proposal's own interval counts from the end of the video, so during the credits it would wait longer.
    if let autoPlaySeconds { dateOfAutomaticAcceptance = Date(timeIntervalSinceNow: autoPlaySeconds) }
    updateCountdown()
    timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.updateCountdown() }
    }
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    timer?.invalidate()
  }

  private func updateCountdown() {
    guard let date = dateOfAutomaticAcceptance else {
      countdown.text = nil
      return
    }
    let seconds = max(0, Int(date.timeIntervalSinceNow.rounded(.up)))
    countdown.text = "Startet in \(seconds) s"
  }

  private func label(_ text: String, style: UIFont.TextStyle, color: UIColor) -> UILabel {
    let label = UILabel()
    label.text = text
    label.font = .preferredFont(forTextStyle: style)
    label.textColor = color
    label.numberOfLines = 2
    return label
  }
}
#endif
