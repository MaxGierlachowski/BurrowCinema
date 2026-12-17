import ExpoModulesCore
import React
import SwiftUI

struct TabRecord: Record {
  @Field var key: String = ""
  @Field var title: String = ""
  /// SF Symbol name.
  @Field var systemImage: String = ""
  /// The search tab: tvOS shows its search field and keyboard above the tab's content.
  @Field var search: Bool = false
}

final class SidebarTabsProps: ExpoSwiftUI.ViewProps {
  @Field var tabs: [TabRecord] = []
  @Field var selectedKey: String = ""
  @Field var searchPrompt: String = ""
  /// The person picked a tab: `{ key }`.
  var onSelect = EventDispatcher()
  /// The text in the search field: `{ text }`.
  var onSearchText = EventDispatcher()
  /// The tabs' safe area (TV overscan plus the room of the sidebar): `{ top, left, bottom, right }`.
  var onSafeAreaInsets = EventDispatcher()
}

/// Navigation like the Apple TV app: a SwiftUI TabView in the sidebar style, which tvOS shows as the collapsible
/// sidebar on the left. React renders one child per tab, in the order of `tabs`; each becomes that tab's content.
struct SidebarTabsView: ExpoSwiftUI.View, ExpoSwiftUI.WithHostingView {
  @ObservedObject var props: SidebarTabsProps
  @State private var searchText = ""

  var body: some View {
    TabView(selection: selection) {
      ForEach(Array(props.tabs.enumerated()), id: \.element.key) { index, tab in
        Tab(tab.title, systemImage: tab.systemImage, value: tab.key, role: tab.search ? .search : nil) {
          if tab.search {
            NavigationStack {
              content(at: index)
                .searchable(text: $searchText, prompt: props.searchPrompt)
                .background(SelectPressesReachNativeViews())
            }
          } else {
            content(at: index)
          }
        }
      }
    }
    .tabViewStyle(.sidebarAdaptable)
    .onChange(of: searchText) { _, text in props.onSearchText(["text": text]) }
  }

  private var selection: Binding<String> {
    Binding(
      get: { props.selectedKey },
      set: { key in
        guard key != props.selectedKey else { return }
        // Shown right away; React confirms with the next selectedKey.
        props.selectedKey = key
        props.objectWillChange.send()
        props.onSelect(["key": key])
      }
    )
  }

  @ViewBuilder
  private func content(at index: Int) -> some View {
    if let children = props.children, children.indices.contains(index) {
      // React children arrive as existentials; erasing them is the only way into a ViewBuilder (Expo's Children()
      // does the same). The child's identity keeps a remounted React view from landing in the old host.
      let child: any View = children[index].childView
      // The page draws edge to edge; SwiftUI's safe area does not reach the hosted UIKit view, so React gets it.
      GeometryReader { proxy in
        AnyView(child).id(children[index].childIdentity).ignoresSafeArea()
          .onChange(of: proxy.safeAreaInsets, initial: true) { _, insets in
            props.onSafeAreaInsets(["top": insets.top, "left": insets.leading, "bottom": insets.bottom, "right": insets.trailing])
          }
      }
    }
  }
}

/// react-native-tvos puts Select recognizers on the React root view (RCTTVRemoteSelectHandler) to report Select to JS.
/// They cancel the Select presses of every view below them, and the keys of the search tab's system keyboard take Select
/// as plain presses: the remote typed nothing. So the React Select recognizers above the search tab report without
/// cancelling; React's own pressables have recognizers of their own and are not affected.
private struct SelectPressesReachNativeViews: UIViewRepresentable {
  func makeUIView(context: Context) -> AncestorsView { AncestorsView() }
  func updateUIView(_ uiView: AncestorsView, context: Context) {}

  final class AncestorsView: UIView {
    override func didMoveToWindow() {
      super.didMoveToWindow()
      guard window != nil else { return }
      var ancestor = superview
      while let view = ancestor {
        for case let recognizer as RCTTVRemoteSelectGestureRecognizer in view.gestureRecognizers ?? [] {
          recognizer.cancelsTouchesInView = false
        }
        ancestor = view.superview
      }
    }
  }
}
