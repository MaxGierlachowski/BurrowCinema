import XCTest

/// Drives the freshly installed Burrow Cinema app with the Siri Remote, like a person on the couch, against the mock
/// Jellyfin (.github/scripts/mock-jellyfin.cjs). smoke_tvos.sh checks the mock's report afterwards.
/// Screenshots go to the folder in SMOKE_OUT (passed as TEST_RUNNER_SMOKE_OUT to xcodebuild).
final class RemoteUITests: XCTestCase {
  // APP_BUNDLE (TEST_RUNNER_APP_BUNDLE) for builds under another bundle id, e.g. a developer's own Apple TV.
  let app = XCUIApplication(bundleIdentifier: ProcessInfo.processInfo.environment["APP_BUNDLE"] ?? "io.mxgi.burrowcinema")
  let remote = XCUIRemote.shared

  override func setUp() {
    continueAfterFailure = true
    app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]  // the checks look for the German texts
  }

  func shot(_ name: String) {
    let screenshot = XCUIScreen.main.screenshot()
    if let out = ProcessInfo.processInfo.environment["SMOKE_OUT"] {
      try? screenshot.pngRepresentation.write(to: URL(fileURLWithPath: out).appendingPathComponent("\(name).png"))
    }
    let attachment = XCTAttachment(screenshot: screenshot)
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  func press(_ button: XCUIRemote.Button, times: Int = 1) {
    for _ in 0..<times {
      remote.press(button)
      usleep(500_000)
    }
  }

  /// Label of the focused element (a card's label includes its texts; a sidebar cell carries it on its button).
  func focused() -> String {
    // firstMatch stops at the focused element; element(matching:) checks the whole tree for a second one, which timed
    // out on CI's slower simulator.
    let element = app.descendants(matching: .any).matching(NSPredicate(format: "hasFocus == true")).firstMatch
    guard element.exists else { return "" }
    if !element.label.isEmpty { return element.label }
    // Apple's player focuses elements without a label of their own (its tabs carry it on a text inside).
    let button = element.buttons.firstMatch
    if button.exists { return button.label }
    let text = element.staticTexts.firstMatch
    return text.exists ? text.label : element.identifier
  }

  /// Presses the direction until the focused element shows the text, like the Android TV driver.
  @discardableResult
  func focus(_ text: String, _ direction: XCUIRemote.Button, presses: Int = 12) -> Bool {
    for _ in 0...presses {
      let current = focused()
      print("focus: [\(current)]")
      if current.contains(text) { return true }
      press(direction)
    }
    XCTFail("no focus on \(text), focused: \(focused())")
    return false
  }

  /// Store screenshots in demo mode (store-shots-ios.yml), as attachments; SHOT_LANG (TEST_RUNNER_SHOT_LANG) en for
  /// English, otherwise German.
  func testStoreScreenshots() {
    let english = ProcessInfo.processInfo.environment["SHOT_LANG"] == "en"
    if english { app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"] }
    app.launch()
    let demo = english ? "try the demo" : "Demo ansehen"
    XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", demo)).firstMatch.waitForExistence(timeout: 30), "login has no demo button")
    focus(demo, .down)
    press(.select)
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "demo started")
    sleep(10)
    shot("store-1-home")
    for (path, name) in [("item/dm2", "store-2-movie"), ("item/ds1", "store-3-series"), ("library/Movie", "store-4-movies"), ("folders", "store-5-folders")] {
      app.open(URL(string: "burrow-cinema://\(path)")!)
      sleep(8)
      shot(name)
    }
  }

  /// The search tab's keyboard takes the remote's Select presses.
  func testSearchWithRemote() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(4)
    focus("Start", .left)
    focus("Suche", .down)
    press(.select)
    sleep(3)
    search()
  }

  func testCouchSession() {
    app.launch()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
    login()
    tabs()
    nextEpisode()
  }

  /// Run by smoke_tvos.sh after it emptied the app's Caches, as tvOS does when storage runs low: still signed in.
  func testSignedInAfterPurge() {
    app.launch()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
    // The sidebar exists only when signed in; its Start entry carries the house symbol.
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "still signed in after the purge")
    shot("18-after-purge")
  }

  /// Run by smoke_tvos.sh: "Her" comes from the server as HLS, with the stream the server prefers first and a fallback
  /// after it, and the preferred one starts slowly (mock-jellyfin.cjs, appleStream). Apple's player must play it.
  func testServerStream() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(4)
    focus("Whiplash", .down)
    focus("Her", .right)
    press(.playPause)
    sleep(25)
    shot("18-server-stream")
    press(.menu)
    sleep(3)
  }

  /// Run by smoke_tvos.sh after the couch session: with the app icon focused on the home screen, the Top Shelf shows
  /// Weiterschauen; Select opens the title in the app (also from a closed app, with Menu back to Start), Play/Pause
  /// plays it.
  func testTopShelf() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(5) // the app publishes the shelf once the home rows are loaded
    let home = XCUIApplication(bundleIdentifier: "com.apple.HeadBoard")
    let icon = home.icons["Burrow Cinema"]
    // tvOS fetches the shelf on its own schedule: about five minutes after the app first reports new content.
    func focusShelf(timeout: TimeInterval) {
      remote.press(.home)
      sleep(3)
      for _ in 0..<8 where !icon.hasFocus { press(.right) }
      XCTAssertTrue(icon.hasFocus, "app icon on the home screen")
      let arrival = home.cells.matching(NSPredicate(format: "identifier == 'LabeledContentTopShelfCell' AND label == 'Arrival'")).firstMatch
      XCTAssertTrue(arrival.waitForExistence(timeout: timeout), "Top Shelf shows Weiterschauen")
      press(.up)
      sleep(2)
    }
    focusShelf(timeout: 330)
    shot("19-top-shelf")
    // From the shelf with the app closed: the link starts the app on the title, and Menu goes back to Start instead of
    // leaving the app.
    app.terminate()
    focusShelf(timeout: 20)
    press(.select)
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
    XCTAssertTrue(app.buttons["Von vorne"].waitForExistence(timeout: 20), "Select on the shelf opens the title")
    shot("20-from-top-shelf")
    press(.menu)
    sleep(3)
    shot("20-back-from-top-shelf")
    XCTAssertEqual(app.state, .runningForeground, "Menu on a title opened from the shelf stays in the app")
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 10), "Menu on a title opened from the shelf goes to Start")
    focusShelf(timeout: 20)
    press(.playPause)
    sleep(8)
    shot("21-played-from-top-shelf")
    press(.menu)
    sleep(3)
  }

  /// Run by smoke_tvos.sh: "Tenet" is a Blu-ray remux (MKV with DTS 5.1 and PGS, mock-jellyfin.cjs) that Apple's
  /// player only gets converted by the server, so on Automatisch the app asks for AetherEngine. AetherEngine needs the
  /// hardware video decoder to play under Apple's player UI, and the simulator has none: it gives up, and Apple's
  /// player plays on with the server's stream and a notice. AetherEngine's own playback is tested on an Apple TV.
  func testSecondPlayer() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(4)
    focus("Whiplash", .down)
    focus("Tenet", .right)
    press(.playPause)
    sleep(3)
    shot("22-second-player-fallback")
    sleep(13)
    press(.menu)
    sleep(3)
  }

  /// Run by smoke_tvos.sh: "Player" in the transport bar plays Drive on in AetherEngine from where it is (which in the
  /// simulator hands back to Apple's player, see testSecondPlayer).
  func testPlayerSwitch() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(4)
    focus("Whiplash", .down)
    focus("Drive", .right)
    press(.playPause)
    sleep(12)
    technikTab()
    pick("AetherEngine", inMenu: "Player")
    sleep(8)
    shot("24-player-switched")
    press(.menu)
    sleep(3)
  }

  /// Run by smoke_tvos.sh after testSecondPlayer: with "Immer Apple-Player" in the settings Tenet comes from the
  /// server, as without AetherEngine. Puts the setting back to Automatisch.
  func testAlwaysApplePlayer() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(4)
    choosePlayer("Immer Apple-Player")
    focus("Start", .up)
    press(.select)
    sleep(3)
    focus("Whiplash", .down)
    focus("Tenet", .right)
    press(.playPause)
    sleep(12)
    shot("26-always-apple-player")
    press(.menu)
    sleep(3)
    choosePlayer("Automatisch")
  }

  /// Run by smoke_tvos.sh: Einstellungen › Open-Source-Lizenzen lists AetherEngine and FFmpeg with their texts, which
  /// the remote scrolls through paragraph by paragraph.
  func testLicenses() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(4)
    focus("Start", .left)
    focus("Einstellungen", .down)
    press(.select)
    sleep(3)
    focus("Lizenzen anzeigen", .down, presses: 40)
    press(.select)
    sleep(3)
    XCTAssertTrue(app.staticTexts["AetherEngine 7.83.1"].waitForExistence(timeout: 10), "AetherEngine listed")
    shot("27-licenses")
    press(.down, times: 12)
    shot("28-license-text")
    press(.menu)
    sleep(2)
  }

  /// The first row of Wiedergabe in the settings (Apple TV only): Automatisch, Immer Apple-Player, Immer AetherEngine.
  func choosePlayer(_ option: String) {
    focus("Start", .left)
    focus("Einstellungen", .down)
    press(.select)
    sleep(3)
    // Focus enters the row on the option nearest to where it comes from (on CI the last one), so go down to the row,
    // left to its start, then right to the option.
    let options = ["Automatisch", "Immer Apple-Player", "Immer AetherEngine"]
    for _ in 0..<12 where !options.contains(focused()) { press(.down) }
    focus("Automatisch", .left, presses: 3)
    if option != "Automatisch" { focus(option, .right) }
    press(.select)
    sleep(1)
    shot("25-player-\(option == "Automatisch" ? "auto" : "apple")")
    press(.menu)
    sleep(1)
  }

  /// Down opens the info panel on its first tab, Info; next to it "Technik" names the player and why.
  func technikTab() {
    press(.down)
    sleep(1)
    focus("Technik", .right, presses: 3)
    sleep(2)
    shot("23-technik")
    let player = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Apple-Player'")).firstMatch
    XCTAssertTrue(player.exists, "Technik names the player")
    press(.menu)
    sleep(2)
  }

  /// Select shows the transport bar, Up goes to its menus (ours first, then Apple's); picks the option of one.
  func pick(_ option: String, inMenu menu: String) {
    press(.select)
    sleep(1)
    press(.up)
    focus(menu, .right, presses: 6)
    press(.select)
    sleep(1)
    focus(option, .down, presses: 4)
    shot("23-menu-\(menu.lowercased())")
    press(.select)
  }

  /// Server address with the system keyboard, then Quick Connect (the mock approves the code).
  func login() {
    XCTAssertTrue(app.textFields.firstMatch.waitForExistence(timeout: 30), "login screen")
    sleep(2)
    shot("01-login")
    press(.select)
    sleep(2)
    app.typeText(ProcessInfo.processInfo.environment["MOCK_URL"] ?? "http://127.0.0.1:8096")
    shot("02-keyboard")
    press(.menu)
    // Menu closes the system keyboard, which has a Weiter of its own; on a slow machine (CI) that takes a moment, and
    // presses meant for the page landed in the keyboard. So wait for it to close, then go to the page's Weiter.
    for _ in 0..<10 where app.keyboards.count > 0 { sleep(1) }
    focus("Weiter", .down)
    press(.select)
    // The sidebar exists only when signed in; its Start entry carries the house symbol.
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 40), "signed in")
    sleep(6)
    shot("03-start")
  }

  /// Left into the sidebar; for every tab down to it, Select opens it, Menu brings the sidebar back. Then Start.
  /// Run by smoke_tvos.sh: Oppenheimer is in neither Radarr nor Jellyfin. One press on Abspielen requests it with the
  /// defaults (On Demand, the profile for this 1080p screen), the status box follows Radarr, and the player starts by
  /// itself once Jellyfin has the film (mock-jellyfin.cjs: about 9 s).
  func testPlayOnDemand() {
    app.launch()
    XCTAssertTrue(app.buttons["house"].waitForExistence(timeout: 30), "signed in")
    sleep(3)
    focus("Start", .left)
    focus("Suche", .down)
    press(.select)
    sleep(3)
    app.typeText("Oppenheimer")
    sleep(4)
    focus("Oppenheimer", .down)
    press(.select)
    sleep(4)
    shot("30-on-demand-detail")
    XCTAssertTrue(app.buttons["Abspielen"].waitForExistence(timeout: 10), "Abspielen before the film is in Jellyfin")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'On Demand'")).firstMatch.exists, "line with the defaults")
    focus("Abspielen", .up)
    press(.select)
    let box = app.staticTexts.matching(NSPredicate(format: "label IN {'Wird gesucht', 'Wird bereitgestellt', 'Wird in Jellyfin aufgenommen'}")).firstMatch
    XCTAssertTrue(box.waitForExistence(timeout: 10), "status box after the press")
    shot("31-on-demand-box")
    sleep(20)
    shot("32-on-demand-playing")
    press(.menu)
    sleep(3)
  }

  func tabs() {
    focus("Start", .left)
    shot("04-sidebar")
    let tabs = ["Suche", "Filme", "Serien", "Ordner", "Downloads", "Einstellungen"]
    for (index, tab) in tabs.enumerated() {
      focus(tab, .down)
      press(.select)
      sleep(3)
      if tab == "Suche" { search() }
      shot(String(format: "%02d-tab-%@", 5 + index, tab.lowercased()))
      press(.menu)
      sleep(1)
    }
    focus("Start", .up)
    press(.select)
    sleep(3)
  }

  /// Types on the search tab's system keyboard key by key with the remote, as a person does (typeText would bypass the
  /// remote's Select presses).
  func typeWithRemote(_ text: String) {
    let keys = app.keyboards.keys
    // Focus is reported on the keyboard, not on a key; the focused key is the one drawn larger.
    func focusedKey() -> XCUIElement? { keys.allElementsBoundByIndex.max { $0.frame.height < $1.frame.height } }
    for character in text {
      let target = keys[String(character)]
      XCTAssertTrue(target.waitForExistence(timeout: 5), "key \(character)")
      for _ in 0..<40 {
        guard let current = focusedKey(), current.label != target.label else { break }
        press(current.frame.midX > target.frame.midX ? .left : .right)
      }
      XCTAssertEqual(focusedKey()?.label, target.label, "focus on key \(character)")
      press(.select)
    }
  }

  /// The system keyboard of the search tab, typed with the remote, finds Dune in the library.
  func search() {
    typeWithRemote("dune")
    XCTAssertEqual(app.searchFields.firstMatch.value as? String, "dune", "typed with the remote")
    sleep(4)
    shot("05-search-typed")
    print("SEARCH focused: [\(focused())]")
    let dune = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Dune'")).firstMatch
    XCTAssertTrue(dune.waitForExistence(timeout: 10), "search result")
    // The cards of the result rows have the size of the Start page's posters (124 dp times the Apple TV scale of 2).
    XCTAssertGreaterThanOrEqual(dune.frame.width, 240, "search result card at the Apple TV size")
  }

  /// "Nächste Folgen": the episode page, back, then Play/Pause on the card plays S1:F2 in Apple's player; skip the
  /// intro, the credits bring up Up Next, F3 starts by itself.
  func nextEpisode() {
    // The first Severance card is the "Nächste Folgen" row (S1:F2).
    focus("Severance", .down)
    shot("11-next-episodes-row")
    press(.select)
    sleep(4)
    shot("12-episode")
    XCTAssertTrue(app.buttons["Abspielen"].exists, "episode page")
    press(.menu)
    sleep(3)
    focus("Severance, Staffel 1, Folge 2", .down)
    press(.playPause)
    sleep(6)
    shot("13-intro")
    press(.select)
    sleep(3)
    shot("14-after-skip")
    sleep(25)
    shot("15-up-next")
    sleep(15)
    shot("16-next-episode")
    press(.menu, times: 3)
    sleep(4)
    shot("17-back")
    XCTAssertEqual(app.state, .runningForeground)
  }
}
