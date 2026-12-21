import Foundation

/// German on German devices, English everywhere else, like the app's own texts (shared/i18n.ts).
let isGerman = Locale.preferredLanguages.first?.hasPrefix("de") ?? false

func tr<T>(_ german: T, _ english: T) -> T { isGerman ? german : english }
