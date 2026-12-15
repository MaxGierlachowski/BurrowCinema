import XCTest

/// Drives the freshly installed BurrowCinema app with the Siri Remote, like a person on the couch, against the mock
/// Jellyfin (.github/scripts/mock-jellyfin.cjs). smoke_tvos.sh checks the mock's report afterwards.
/// Screenshots go to the folder in SMOKE_OUT (passed as TEST_RUNNER_SMOKE_OUT to xcodebuild).
final class RemoteUITests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "app.burrowcinema")
  let remote = XCUIRemote.shared

  override func setUp() {
    continueAfterFailure = true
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

  /// Label of the focused element (a card's label includes its texts).
  func focused() -> String {
    let element = app.descendants(matching: .any).element(matching: NSPredicate(format: "hasFocus == true"))
    return element.exists ? element.label : ""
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

  func testCouchSession() {
    app.launch()
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
    login()
    tabs()
    nextEpisode()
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
    press(.down)
    press(.select)
    XCTAssertTrue(app.tabBars.buttons["Start"].waitForExistence(timeout: 40), "signed in")
    sleep(6)
    shot("03-start")
  }

  /// Up into the tab bar, along it from Start to Einstellungen and back.
  func tabs() {
    focus("Start", .up)
    let tabs = ["Filme", "Serien", "Suche", "Ordner", "Downloads", "Einstellungen"]
    for (index, tab) in tabs.enumerated() {
      focus(tab, .right)
      sleep(3)
      shot(String(format: "%02d-tab-%@", 4 + index, tab.lowercased()))
    }
    focus("Start", .left)
    sleep(3)
  }

  /// "Nächste Folgen": S1:F2 in Apple's player, skip the intro, the credits bring up Up Next, F3 starts by itself.
  func nextEpisode() {
    // The first Severance card is the "Nächste Folgen" row (S1:F2).
    focus("Severance", .down)
    shot("10-next-episodes-row")
    press(.select)
    sleep(4)
    shot("11-episode")
    focus("Abspielen", .down)
    press(.select)
    sleep(6)
    shot("12-intro")
    press(.select)
    sleep(3)
    shot("13-after-skip")
    sleep(25)
    shot("14-up-next")
    sleep(15)
    shot("15-next-episode")
    press(.menu, times: 3)
    sleep(4)
    shot("16-back")
    XCTAssertEqual(app.state, .runningForeground)
  }
}
