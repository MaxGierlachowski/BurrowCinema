import ExpoModulesCore

/// The tvOS sidebar (since tvOS 18) as a native view; see SidebarTabsView.
public final class AppleTvTabsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleTvTabs")

    View(SidebarTabsView.self)
  }
}
