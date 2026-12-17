import UIKit

/**
 The "Technik" tab next to Apple's "Info" in the player's info panel (AVPlayerViewController.customInfoViewControllers):
 which player plays and why, the file on the server, what the server does with it, what reaches the TV and the sound
 path. Live while it is open. The same facts as the playback log, without titles, addresses or tokens.
 */
@MainActor
final class TechInfoViewController: UIViewController {
  private let rows: () -> [(String, String)]
  private let grid = UIStackView()
  private var timer: Timer?

  init(rows: @escaping () -> [(String, String)]) {
    self.rows = rows
    super.init(nibName: nil, bundle: nil)
    title = "Technik"
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("not used") }

  override func viewDidLoad() {
    super.viewDidLoad()
    grid.axis = .vertical
    grid.spacing = 4
    grid.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(grid)
    NSLayoutConstraint.activate([
      grid.topAnchor.constraint(equalTo: view.topAnchor, constant: 20),
      grid.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 60),
      grid.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -60),
    ])
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    refresh()
    timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.refresh() }
    }
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    timer?.invalidate()
    timer = nil
  }

  private func refresh() {
    let rows = rows()
    if grid.arrangedSubviews.count != rows.count {
      grid.arrangedSubviews.forEach { $0.removeFromSuperview() }
      rows.forEach { _ in grid.addArrangedSubview(Self.row()) }
    }
    for (row, (name, value)) in zip(grid.arrangedSubviews, rows) {
      guard let labels = (row as? UIStackView)?.arrangedSubviews as? [UILabel] else { continue }
      labels[0].text = name
      labels[1].text = value
    }
    let size = grid.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize)
    preferredContentSize = CGSize(width: view.bounds.width, height: size.height + 40)
  }

  private static func row() -> UIStackView {
    let name = UILabel()
    name.font = .preferredFont(forTextStyle: .callout)
    name.textColor = .secondaryLabel
    name.widthAnchor.constraint(equalToConstant: 260).isActive = true
    let value = UILabel()
    value.font = .preferredFont(forTextStyle: .callout)
    value.numberOfLines = 2
    let row = UIStackView(arrangedSubviews: [name, value])
    row.spacing = 24
    row.alignment = .firstBaseline
    return row
  }
}
