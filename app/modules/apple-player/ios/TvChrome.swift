#if os(tvOS)
import AVKit
import UIKit

/**
 Apple TV: everything goes into AVKit's own places. The skip button is a contextual action, the menus sit in the
 transport bar, "Technik" is a tab in the info panel, chapters are markers in the scrubbing bar and the next episode is
 the system's content proposal (UpNextViewController).
 */
@MainActor
final class TvChrome: PlayerChrome {
  private let controller: AVPlayerViewController
  private let send: SendEvent

  init(controller: AVPlayerViewController, send: @escaping SendEvent, technicalRows: @escaping () -> [(String, String)]) {
    self.controller = controller
    self.send = send
    controller.customInfoViewControllers = [TechInfoViewController(rows: technicalRows)]
  }

  var skip: SkipRecord? {
    didSet {
      controller.contextualActions = skip.map { skip in
        [UIAction(title: skip.title) { [weak self] _ in self?.send("onSkip", ["id": skip.id]) }]
      } ?? []
    }
  }

  var menus: [MenuRecord] = [] {
    didSet {
      controller.transportBarCustomMenuItems = menus.map { menu in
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
    }
  }

  var upNext: UpNextRecord? {
    didSet { applyUpNext() }
  }

  func itemChanged(_ item: AVPlayerItem, chapters: [ChapterRecord], time: @escaping (Double) -> Double) {
    item.navigationMarkerGroups = chapters.isEmpty ? [] : [Self.markers(chapters, time: time)]
    applyUpNext()
  }

  func progress(position: Double, duration: Double?) {}

  /// The system shows the proposal with our card (AVPlayerViewControllerDelegate, shouldPresent).
  func presentProposal() {
    controller.contentProposalViewController = UpNextViewController(subtitle: upNext?.subtitle, autoPlaySeconds: upNext?.autoPlaySeconds)
  }

  private func applyUpNext() {
    guard let item = controller.player?.currentItem else { return }
    guard let upNext else {
      item.nextContentProposal = nil
      return
    }
    let time = upNext.transitionSeconds.map { CMTime(seconds: $0, preferredTimescale: 600) } ?? .indefinite
    let propose = { (image: UIImage?) in
      let proposal = AVContentProposal(contentTimeForTransition: time, title: upNext.title, previewImage: image)
      // NaN: no automatic start, the proposal waits for the user.
      proposal.automaticAcceptanceInterval = upNext.autoPlaySeconds ?? .nan
      item.nextContentProposal = proposal
    }
    propose(nil)
    Metadata.loadImage(upNext.artworkUrl) { image in
      if image != nil, item.nextContentProposal?.title == upNext.title { propose(image) }
    }
  }

  /// Chapter markers for the scrubbing bar; a marker without duration lasts until the next one.
  private static func markers(_ chapters: [ChapterRecord], time: (Double) -> Double) -> AVNavigationMarkersGroup {
    let markers = chapters.map { chapter in
      AVTimedMetadataGroup(
        items: [Metadata.item(.commonIdentifierTitle, chapter.title as NSString)],
        timeRange: CMTimeRange(start: CMTime(seconds: time(chapter.startSeconds), preferredTimescale: 600), duration: .zero)
      )
    }
    return AVNavigationMarkersGroup(title: nil, timedNavigationMarkers: markers)
  }
}
#endif
