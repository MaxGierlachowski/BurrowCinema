import ExpoModulesCore
import SwiftUI

struct TabRecord: Record {
  @Field var key: String = ""
  @Field var title: String = ""
  /// SF Symbol name.
  @Field var systemImage: String = ""
}

final class SidebarTabsProps: ExpoSwiftUI.ViewProps {
  @Field var tabs: [TabRecord] = []
  @Field var selectedKey: String = ""
  /// The person picked a tab: `{ key }`.
  var onSelect = EventDispatcher()
}

/// Navigation like the Apple TV app: a SwiftUI TabView in the sidebar style, which tvOS shows as the collapsible
/// sidebar on the left. React renders one child per tab, in the order of `tabs`; each becomes that tab's content.
struct SidebarTabsView: ExpoSwiftUI.View, ExpoSwiftUI.WithHostingView {
  @ObservedObject var props: SidebarTabsProps

  var body: some View {
    if #available(tvOS 18.0, *) {
      TabView(selection: selection) {
        ForEach(Array(props.tabs.enumerated()), id: \.element.key) { index, tab in
          Tab(tab.title, systemImage: tab.systemImage, value: tab.key) {
            content(at: index)
          }
        }
      }
      .tabViewStyle(.sidebarAdaptable)
    }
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
      AnyView(child).id(children[index].childIdentity).ignoresSafeArea()
    }
  }
}
