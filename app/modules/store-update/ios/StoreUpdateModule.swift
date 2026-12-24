import ExpoModulesCore
import StoreKit

/// The facts that tell TestFlight, App Store and development installs apart; `installSource` in shared/storeUpdate.ts
/// decides.
public final class StoreUpdateModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StoreUpdate")

    Constant("version") { Self.info("CFBundleShortVersionString") }
    Constant("build") { Self.info("CFBundleVersion") }

    AsyncFunction("installFacts") { () async -> [String: Any] in
      var facts: [String: Any] = ["development": Self.isDevelopment]
      if Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt" {
        facts["environment"] = "Sandbox"
      } else if !Self.isDevelopment, case .verified(let transaction) = try? await AppTransaction.shared {
        facts["environment"] = transaction.environment.rawValue
      }
      return facts
    }
  }

  private static func info(_ key: String) -> String {
    Bundle.main.object(forInfoDictionaryKey: key) as? String ?? ""
  }

  /// Simulator, Xcode, ad hoc and enterprise installs: their provisioning profile names the devices. Store builds have
  /// no profile, or one without devices.
  private static let isDevelopment: Bool = {
    #if targetEnvironment(simulator)
    return true
    #else
    guard
      let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
      let profile = try? Data(contentsOf: url)
    else { return false }
    return ["ProvisionedDevices", "ProvisionsAllDevices"].contains { profile.range(of: Data($0.utf8)) != nil }
    #endif
  }()
}
