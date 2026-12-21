import UIKit

/**
 "Technik": on Apple TV a tab next to Apple's "Info" in the player's info panel (TvChrome), on iPhone a sheet from the
 player's menu button (PhoneChrome). Which player plays and why, the file on the server, what the server does with it, what reaches the TV and the sound
 path. Live while it is open. The same facts as the playback log, without titles, addresses or tokens.
 */
@MainActor
final class TechInfoViewController: UIViewController {
  private let rows: () -> [(String, String)]
  private let grid = UIStackView()
  private var timer: Timer?
  #if os(tvOS)
    private let margin: CGFloat = 60
    private let nameWidth: CGFloat = 260
    private let valueLines = 2
  #else
    private let margin: CGFloat = 20
    private let nameWidth: CGFloat = 110
    private let valueLines = 0
  #endif

  init(rows: @escaping () -> [(String, String)]) {
    self.rows = rows
    super.init(nibName: nil, bundle: nil)
    title = tr("Technik", "Tech info")
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("not used") }

  override func viewDidLoad() {
    super.viewDidLoad()
    #if os(iOS)
      view.backgroundColor = .systemBackground
    #endif
    grid.axis = .vertical
    grid.spacing = 4
    grid.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(grid)
    #if os(tvOS)
      let (top, leading, trailing) = (view.topAnchor, view.leadingAnchor, view.trailingAnchor)
    #else
      let area = view.safeAreaLayoutGuide
      let (top, leading, trailing) = (area.topAnchor, area.leadingAnchor, area.trailingAnchor)
    #endif
    NSLayoutConstraint.activate([
      grid.topAnchor.constraint(equalTo: top, constant: 20),
      grid.leadingAnchor.constraint(equalTo: leading, constant: margin),
      grid.trailingAnchor.constraint(lessThanOrEqualTo: trailing, constant: -margin),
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
      rows.forEach { _ in grid.addArrangedSubview(row()) }
    }
    for (row, (name, value)) in zip(grid.arrangedSubviews, rows) {
      guard let labels = (row as? UIStackView)?.arrangedSubviews as? [UILabel] else { continue }
      labels[0].text = name
      labels[1].text = value
    }
    let size = grid.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize)
    preferredContentSize = CGSize(width: view.bounds.width, height: size.height + 40)
  }

  private func row() -> UIStackView {
    let name = UILabel()
    name.font = .preferredFont(forTextStyle: .callout)
    name.textColor = .secondaryLabel
    name.widthAnchor.constraint(equalToConstant: nameWidth).isActive = true
    let value = UILabel()
    value.font = .preferredFont(forTextStyle: .callout)
    value.numberOfLines = valueLines
    let row = UIStackView(arrangedSubviews: [name, value])
    row.spacing = 24
    row.alignment = .firstBaseline
    return row
  }
}
