import XCTest

/// Drives Apple's player on an iPhone (modules/apple-player, PhoneChrome) with touches, against a signed-in app.
/// Titles come in by id, so the same test runs against the mock or a real server:
/// - ENGINE_ITEM (TEST_RUNNER_ENGINE_ITEM): a file AetherEngine plays (MKV with DTS and picture subtitles).
/// - EPISODE_ITEM (TEST_RUNNER_EPISODE_ITEM): an episode with an intro and credits segment, a next episode and chapters;
///   INTRO_SECONDS, CREDITS_SECONDS (a time inside each) and EPISODE_SECONDS (its length).
/// Screenshots are attachments of the result bundle; the accessibility tree of every step too (for new checks).
final class PhoneUITests: XCTestCase {
  // APP_BUNDLE (TEST_RUNNER_APP_BUNDLE) for builds under another bundle id, e.g. a developer's own device.
  let app = XCUIApplication(bundleIdentifier: ProcessInfo.processInfo.environment["APP_BUNDLE"] ?? "io.mxgi.burrowcinema")
  let environment = ProcessInfo.processInfo.environment

  override func setUp() {
    continueAfterFailure = true
  }

  func shot(_ name: String) {
    let screenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    screenshot.name = name
    screenshot.lifetime = .keepAlways
    add(screenshot)
    let tree = XCTAttachment(string: app.debugDescription)
    tree.name = "\(name).tree"
    tree.lifetime = .keepAlways
    add(tree)
  }

  /// SHOT_LANG (TEST_RUNNER_SHOT_LANG) en starts the app in English, otherwise German, the language the tests look for.
  var english: Bool { environment["SHOT_LANG"] == "en" }

  func launch() {
    app.launchArguments = english ? ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"] : ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
    app.launch()
    sleep(5)
  }

  func item(_ key: String) throws -> String {
    guard let id = environment[key], !id.isEmpty else { throw XCTSkip("\(key) not set") }
    return id
  }

  /// Opens a title in the player from its start (the app's deep link, like a tap on Abspielen).
  func play(_ id: String) {
    app.open(URL(string: "burrow-cinema://player/\(id)?start=beginning")!)
  }

  /// A tap on the picture toggles Apple's controls: tapped only once they are gone (they fade out after a few seconds),
  /// so the tap shows them instead of hiding them.
  func showControls() {
    let playPause = app.buttons["Play/Pause"]
    if playPause.exists && playPause.isHittable { return }
    for _ in 0..<10 where playPause.exists {
      sleep(1)
    }
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)).tap()
    XCTAssertTrue(playPause.waitForExistence(timeout: 3), "Apple's controls did not show")
  }

  /// Seconds played, from the scrubbing bar's value ("7 Minuten, 48 Sekunden verstrichen, Noch …").
  func elapsed(_ slider: XCUIElement) -> Double? {
    guard let value = slider.value as? String, let played = value.components(separatedBy: "verstrichen").first else { return nil }
    var seconds = 0.0
    for (unit, factor) in [("Stunde", 3600.0), ("Minute", 60.0), ("Sekunde", 1.0)] {
      if let match = played.firstMatch(of: try! Regex("(\\d+) \(unit)")), let number = Double(match.output[1].substring ?? "") {
        seconds += number * factor
      }
    }
    return seconds
  }

  /// Moves playback to a time, paused so Apple's controls stay: a drag on the scrubbing bar gets near (it does not land
  /// where asked: the bar's accessibility frame differs from the bar it draws), then the 10 second buttons step to
  /// within 10 s. Plays on afterwards.
  func scrub(to seconds: Double, length: Double) {
    showControls()
    let playPause = app.buttons["Play/Pause"]
    playPause.tap()
    sleep(1)
    let slider = app.sliders["Current position"]
    var share = seconds / length
    for _ in 0..<5 {
      slider.adjust(toNormalizedSliderPosition: share)
      sleep(2)
      guard let now = elapsed(slider) else { break }
      print("dragged towards \(seconds) s: at \(now) s")
      if abs(now - seconds) < 300 { break }
      share = min(max(share - (now - seconds) / length / 2, 0), 1)
    }
    for _ in 0..<40 {
      guard let now = elapsed(slider) else { break }
      if abs(now - seconds) < 10 {
        print("scrubbed to \(seconds) s: at \(now) s")
        break
      }
      app.buttons[now < seconds ? "Skip Forward" : "Skip Backward"].tap()
      usleep(700_000)
    }
    playPause.tap()
    sleep(1)
  }

  func closePlayer() {
    showControls()
    let close = app.buttons.matching(NSPredicate(format: "label IN {'Schließen', 'Close', 'Fertig', 'Done'}")).firstMatch
    if close.waitForExistence(timeout: 3) { close.tap() } else { app.swipeDown() }
    sleep(2)
  }

  /// The menu button ("Mehr") opens the app's menus; Technik shows which player plays.
  func openTechnik(_ name: String) {
    let more = app.buttons["Mehr"]
    XCTAssertTrue(more.waitForExistence(timeout: 5), "no Mehr button")
    more.tap()
    sleep(1)
    shot("\(name)-menu")
    let technik = app.buttons["Technik"]
    XCTAssertTrue(technik.waitForExistence(timeout: 3), "no Technik in the menu")
    technik.tap()
    sleep(3)
    shot("\(name)-technik")
    app.swipeDown(velocity: .fast)
    sleep(1)
  }

  /// Store screenshots from the demo mode (made-up titles, no server). Run on a fresh simulator by store-shots-ios.yml;
  /// the screenshots are the attachments named store-*.
  func testStoreScreenshots() throws {
    addUIInterruptionMonitor(withDescription: "notifications") { alert in
      for label in ["Erlauben", "Allow"] where alert.buttons[label].exists {
        alert.buttons[label].tap()
        return true
      }
      return false
    }
    launch()
    let demo = app.buttons[english ? "Try the demo" : "Demo ansehen"]
    XCTAssertTrue(demo.waitForExistence(timeout: 30), "login has no demo button")
    demo.tap()
    sleep(6)
    app.tap()  // lets the interruption monitor answer the notification prompt
    sleep(4)
    shot("store-1-home")
    for (path, name) in [("item/dm2", "store-2-movie"), ("item/ds1", "store-3-series"), ("library/Movie", "store-4-movies"), ("folders", "store-5-folders")] {
      app.open(URL(string: "burrow-cinema://\(path)")!)
      sleep(6)
      shot(name)
    }
  }

  func testEnginePlayer() throws {
    let id = try item("ENGINE_ITEM")
    launch()
    play(id)
    sleep(20)
    shot("engine-playing")
    showControls()
    shot("engine-controls")
    openTechnik("engine")
    closePlayer()
    shot("engine-closed")
  }

  func testEpisodeChrome() throws {
    let id = try item("EPISODE_ITEM")
    // Seconds into the episode: inside the intro segment, at the start of the credits, and its length.
    let intro = Double(environment["INTRO_SECONDS"] ?? "") ?? 0
    let credits = Double(environment["CREDITS_SECONDS"] ?? "") ?? 0
    let length = Double(environment["EPISODE_SECONDS"] ?? "") ?? 0
    guard length > 0 else { throw XCTSkip("INTRO_SECONDS, CREDITS_SECONDS, EPISODE_SECONDS not set") }
    launch()
    play(id)
    sleep(12)
    shot("episode-playing")
    scrub(to: intro, length: length)
    let skip = app.buttons["Intro überspringen"]
    XCTAssertTrue(skip.waitForExistence(timeout: 15), "no skip button in the intro")
    shot("episode-skip")
    // Apple's controls are hidden by now; the button has to take the tap anyway.
    skip.tap()
    sleep(3)
    shot("episode-skipped")

    showControls()
    let more = app.buttons["Mehr"]
    XCTAssertTrue(more.waitForExistence(timeout: 5), "no Mehr button")
    more.tap()
    sleep(1)
    let chapters = app.buttons["Kapitel"]
    if chapters.waitForExistence(timeout: 3) {
      chapters.tap()
      sleep(1)
      shot("episode-chapters")
    } else {
      XCTFail("no Kapitel in the menu")
    }
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.1)).tap()
    sleep(1)

    scrub(to: credits, length: length)
    let decline = app.buttons["Abspann ansehen"]
    XCTAssertTrue(decline.waitForExistence(timeout: 20), "no next episode card")
    shot("episode-upnext")
    decline.tap()
    sleep(2)
    shot("episode-declined")
    closePlayer()
  }

  /// Records Apple's player layout (portrait, landscape, controls shown and hidden) for placing own controls.
  func testExplorePlayerLayout() throws {
    let id = try item("ENGINE_ITEM")
    launch()
    play(id)
    sleep(15)
    shot("explore-portrait-hidden")
    showControls()
    shot("explore-portrait-controls")
    XCUIDevice.shared.orientation = .landscapeLeft
    sleep(4)
    shot("explore-landscape-hidden")
    showControls()
    shot("explore-landscape-controls")
    XCUIDevice.shared.orientation = .portrait
    sleep(2)
    closePlayer()
  }
}
