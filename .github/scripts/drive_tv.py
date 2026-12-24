"""Android TV smoke driver: only D pad, back and media keys, like a remote. Used by smoke.sh tv."""
import re, subprocess, time
from drive import (PKG, SECOND, alive, bounds, card_titles, check, screen_size, crash_report, finish, find, hide_keyboard, key, label, max_position, nodes, opens_trailer, report, reports, sh,
                   shot, step, texts, update_prompt, wait_for, wait_report)

SIDEBAR = {'Start', 'Suche', 'Entdecken', 'Filme', 'Serien', 'Ordner', 'Einstellungen'}


def in_front():
    return PKG in ''.join(re.findall(r'ResumedActivity.*', sh('dumpsys', 'activity', 'activities')))


def focused():
    """Texts of the focused node and its children, for example the title on a focused card."""
    for node in nodes():
        if node.get('focused') == 'true':
            return [label(n) for n in node.iter('node') if label(n)] or [node.get('class', '')]
    return []


def shows(labels, text):
    return any(text in t for t in labels)


def in_sidebar(labels):
    return any(t in SIDEBAR for t in labels)


def focus_to(text, direction, presses=12):
    """Presses the direction until a focused node shows the text."""
    for _ in range(presses + 1):
        if shows(focused(), text):
            return True
        key(f'KEYCODE_DPAD_{direction}')
    return False


def scan_for(text, rows=4, presses=6):
    """Walks the home rows: right along a row, back to its start, then one row down."""
    for _ in range(rows):
        if focus_to(text, 'RIGHT', presses):
            return True
        for _ in range(presses):
            key('KEYCODE_DPAD_LEFT')
            current = focused()
            if shows(current, text):
                return True
            if in_sidebar(current):
                key('KEYCODE_DPAD_RIGHT')
                break
        key('KEYCODE_DPAD_DOWN')
    return shows(focused(), text)


def login():
    step('login')
    update_prompt('tv-1-prompt')
    if not wait_for('Willkommen', 20):
        return check('login screen', False)
    if not focused():
        key('KEYCODE_DPAD_DOWN')  # some TVs only show focus after the first key
    check('a node is focused on the login screen', focused())
    check('server step offers the demo', find('Ohne Server: Demo ansehen'))
    check('server step offers the support', find('Hilfe und Support'))
    # The server field is the first input; typed keys reach a focused field without opening the keyboard.
    for _ in range(4):
        fields = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
        if fields and fields[0].get('focused') == 'true':
            break
        key('KEYCODE_DPAD_UP')
    sh('input', 'text', 'http://10.0.2.2:8096')
    time.sleep(1)
    if not find('http://10.0.2.2:8096'):
        key('KEYCODE_DPAD_CENTER', pause=1.5)
        sh('input', 'text', 'http://10.0.2.2:8096')
        time.sleep(1)
        hide_keyboard(when_unknown=False)
    check('server address entered', find('http://10.0.2.2:8096'))
    shot('tv-login-server')
    if not check('focus Weiter', focus_to('Weiter', 'DOWN')):
        return False
    key('KEYCODE_DPAD_CENTER')
    shown = wait_for('482913', 5)
    if shown:
        shot('tv-0-quickconnect')
        check('Quick Connect step has its buttons', find('Mit Passwort anmelden') and find('Server ändern'), must=False)
    check('Quick Connect code 482913 shown', shown, must=False)  # visible for about 3 s only
    check('Quick Connect shows the QR code', shown and find('QR Code für Quick Connect'), must=False)
    return check('home after Quick Connect', wait_for('Weiterschauen', 15))


def home():
    step('home')
    found = texts()
    for title in ['Start', 'Suche', 'Entdecken', 'Filme', 'Serien', 'Ordner', 'Einstellungen']:
        check(f'sidebar label {title}', title in found)
    for title in ['Weiterschauen', 'Nächste Folgen', 'Zuletzt hinzugefügt: Filme']:
        check(f'home row {title}', title in found, must=title == 'Weiterschauen')
    check('auslosung hidden on TV', 'Auslosung' not in found)
    time.sleep(2)  # backdrop crossfade
    shot('tour-00-home-hero')
    start = focused()
    check('a node is focused on home', start, str(start))
    check('Play in the hero has the first focus', shows(start, 'Fortsetzen') or shows(start, 'Abspielen'), str(start))
    key('KEYCODE_DPAD_DOWN', pause=1.5)
    below = focused()
    check('DPAD_DOWN from the hero goes to the first row, not the sidebar', below and not in_sidebar(below), str(below))
    shot('tour-00-home-down')
    key('KEYCODE_DPAD_UP', pause=1.5)
    check('DPAD_UP returns to the hero', shows(focused(), 'Fortsetzen') or shows(focused(), 'Abspielen'), str(focused()))
    for _ in range(5):
        if in_sidebar(focused()):
            break
        key('KEYCODE_DPAD_LEFT')
    check('DPAD_LEFT reaches the sidebar', in_sidebar(focused()), str(focused()))
    key('KEYCODE_DPAD_RIGHT', pause=1)
    check('DPAD_RIGHT returns to the content', not in_sidebar(focused()) and focused(), str(focused()))


def christmas():
    """December: a sleigh crosses the screen. The emulator runs with animations off (reduced motion), where the
    app leaves the sleigh out; this checks that, a real TV shows the flight."""
    if time.localtime().tm_mon != 12:
        return
    step('christmas sleigh')
    flying = False
    for _ in range(30):  # the log line, because the UI dump waits for animations to end
        log = subprocess.run(['adb', 'logcat', '-d', '-s', 'ReactNativeJS'], capture_output=True, text=True, timeout=30).stdout
        if 'sleigh takes off' in log:
            flying = True
            break
        time.sleep(2)
    check('no sleigh while animations are off', not flying, must=False)


def series_detail():
    """Severance with its logo and Dateien: opening a series must not end the app (crash in 036)."""
    step('series detail')
    if not sidebar('Serien'):
        return
    key('KEYCODE_DPAD_CENTER')
    if check('series detail shows Optionen', wait_for('Optionen', 20)):
        # Check the logo first: opening Optionen can scroll it out of view.
        check('series detail shows the logo', wait_for('Severance', 8), str(texts()))
        if check('focus Trailer', focus_to('Trailer', 'RIGHT', 4), str(focused())):
            opens_trailer(lambda: key('KEYCODE_DPAD_CENTER'))
            check('focus stays on Trailer', shows(focused(), 'Trailer'), str(focused()))
        # Dateien and the other rare actions sit behind Optionen, next to Abspielen.
        if check('focus Optionen', focus_to('Optionen', 'RIGHT', 6), str(focused())):
            key('KEYCODE_DPAD_CENTER')
            check('series detail shows Dateien', wait_for('Dateien', 5))
    time.sleep(5)  # artwork and the deferred rows are drawn by now
    check('app alive on the series detail', alive() and in_front())
    key('KEYCODE_BACK', pause=3)


def resume_arrival():
    step('Arrival')
    if not check('focus Arrival', scan_for('Arrival'), str(focused())):
        return False
    key('KEYCODE_DPAD_CENTER', pause=4)
    check('detail has Fortsetzen focused', shows(focused(), 'Fortsetzen'), str(focused()))
    if not focus_to('Fortsetzen', 'DOWN', 4):
        return False
    key('KEYCODE_DPAD_CENTER')
    first = wait_report(lambda r: reports(r, 'm1', ('playing',)), 25)
    if not check('m1: plays', first):
        return False
    check('m1: resumes at 19 s or later', first[0]['PositionTicks'] >= 19 * SECOND, str(first[0]['PositionTicks']))
    time.sleep(8)

    after = lambda t: lambda r: [e for e in reports(r, 'm1', ('progress',)) if e['at'] >= t]
    t = int(time.time() * 1000)
    key('KEYCODE_MEDIA_PLAY_PAUSE')
    check('m1: play pause key pauses', wait_report(lambda r: [e for e in after(t)(r) if e['IsPaused']], 6))
    shot('tour-00-player-paused')
    t = int(time.time() * 1000)
    key('KEYCODE_MEDIA_PLAY_PAUSE')
    check('m1: play pause key resumes', wait_report(lambda r: [e for e in after(t)(r) if not e['IsPaused']], 6))

    time.sleep(6)  # controls hide after 4 s
    last = max(reports(report(), 'm1'), key=lambda e: e['at'])
    t = int(time.time() * 1000)
    key('KEYCODE_DPAD_RIGHT')

    def skipped(r):
        for e in after(t)(r):
            expected = last['PositionTicks'] + (e['at'] - last['at']) * 10_000 + 10 * SECOND
            if abs(e['PositionTicks'] - expected) <= 3 * SECOND:
                return e
        return None

    check('m1: DPAD_RIGHT skips 10 s', wait_report(skipped, 8), f"before {last['PositionTicks']}")

    for _ in range(3):
        key('KEYCODE_BACK', pause=1)
        if wait_report(lambda r: reports(r, 'm1', ('stopped',)), 4):
            break
    check('m1: stopped after back', reports(report(), 'm1', ('stopped',)))
    check('detail visible after the player', wait_for('Fortsetzen', 8) or find('Abspielen'))
    return True


def mpv_player():
    """Whiplash (XviD AVI) opened by link: plays directly in mpv, the TV's low memory settings included."""
    step('Whiplash in mpv')
    sh('am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'burrow-cinema://player/m5', PKG)
    for_mpv = lambda r: any(p['ItemId'] == 'm5' and p.get('Profile') == 'Burrow Cinema mpv' for p in r.get('playbackInfo', []))
    check('m5: PlaybackInfo with the mpv profile', wait_report(for_mpv, 20))
    check('m5: plays in mpv', wait_report(lambda r: max_position(r, 'm5') >= 5 * SECOND, 30), str(max_position(report(), 'm5')))
    shot('tour-mpv-player')
    for _ in range(4):
        key('KEYCODE_BACK', pause=1)
        if wait_report(lambda r: reports(r, 'm5', ('stopped',)), 4):
            break
    check('m5: stopped after back', reports(report(), 'm5', ('stopped',)))
    check('app alive after mpv', alive() and in_front())


def back_home():
    step('back to home')
    key('KEYCODE_BACK', pause=3)
    check('home focuses Arrival again', shows(focused(), 'Arrival'), str(focused()))
    key('KEYCODE_BACK', pause=0.5)
    check('exit hint shown', find('Zum Beenden erneut Zurück drücken'), must=False)  # the hint shows for 2 s only
    time.sleep(1)
    check('app still in front after one back on home', in_front())


def app_update():
    """Settings, App Update with the remote: look for the update, start it and wait for the Android installer."""
    step('app update')
    for _ in range(5):
        if in_sidebar(focused()):
            break
        key('KEYCODE_DPAD_LEFT')
    if not check('focus Einstellungen in the sidebar', focus_to('Einstellungen', 'DOWN', 8), str(focused())):
        return
    key('KEYCODE_DPAD_CENTER', pause=4)
    if not check('focus Nach Updates suchen', focus_to('Nach Updates suchen', 'DOWN', 30), str(focused())):
        return
    shot('tv-2-settings')
    key('KEYCODE_DPAD_CENTER')
    found = False
    for _ in range(20):
        time.sleep(1)
        found = any(re.fullmatch(r'Version \d+ installieren', t) for t in focused())
        if found:
            break
    if not check('update offered and still focused', found, str(focused()), must=False):
        return
    shot('tv-3-found')
    key('KEYCODE_DPAD_CENTER')
    time.sleep(4)
    shot('tv-4-download')
    focus = ''
    for _ in range(60):
        time.sleep(2)
        focus = ''.join(re.findall(r'mCurrentFocus=.*', sh('dumpsys', 'window')))
        if 'packageinstaller' in focus:
            break
    time.sleep(2)
    shot('tv-5-installer')
    check('APK handed to the Android installer', 'packageinstaller' in focus, focus, must=False)
    key('KEYCODE_BACK', 'KEYCODE_BACK')


def sidebar(label):
    """Opens a sidebar entry with the remote: left into the sidebar, up to the top, down to the label."""
    for _ in range(3):  # pushed screens (detail, settings) have no sidebar: back first
        for _ in range(6):
            if in_sidebar(focused()):
                break
            key('KEYCODE_DPAD_LEFT')
        if in_sidebar(focused()):
            break
        key('KEYCODE_BACK', pause=2)
    for _ in range(8):
        key('KEYCODE_DPAD_UP', pause=0.4)
    print(f'   sidebar after up: {focused()}')
    if not focus_to(label, 'DOWN', 8):
        shot(f'tour-fail-{label.lower()}')
        print(f'!! sidebar entry {label} not reached, focus {focused()}')
        return False
    key('KEYCODE_DPAD_CENTER', pause=4)
    return True


def performance():
    """Memory and frame numbers after the tour, to compare releases on the same emulator."""
    step('performance')
    mem = sh('dumpsys', 'meminfo', PKG)
    for line in mem.splitlines():
        if re.match(r'\s*(TOTAL PSS|TOTAL RSS|Java Heap|Native Heap|Graphics|TOTAL:)', line):
            print('   ' + ' '.join(line.split()))
    frames = sh('dumpsys', 'gfxinfo', PKG)
    for line in frames.splitlines():
        if re.match(r'(Total frames rendered|Janky frames|50th percentile|90th percentile|99th percentile)', line.strip()):
            print('   ' + line.strip())


def discover():
    """Entdecken: down into the rows and back up to the buttons; the page must scroll all the way up again,
    so the title above Details is on screen."""
    step('discover')
    if not sidebar('Entdecken'):
        return
    if not check('discover on TV: model picks', wait_for('Spannend wie Sicario, nur kälter', 20), str(texts()[:20])):
        return
    check('discover on TV: spotlight shows crew', wait_for('Regie Lea Brandt · Mit Mira Okafor, Jonas Wirth', 10), str(texts()[:20]))
    key('KEYCODE_DPAD_RIGHT', pause=2)
    # Two rows down a poster keeps the focus, and its info panel opens beside it.
    key('KEYCODE_DPAD_DOWN', pause=2.5)
    key('KEYCODE_DPAD_DOWN', pause=2.5)
    panel = [x for x in texts() if 'ein ausgedachter Titel' in x and not x.startswith('Kaltfront')]
    check('discover on TV: info panel opens beside the focused poster', bool(panel), str(focused()))
    shot('discover-peek')
    # One to the right: the panel before closes, the row must still show the newly focused poster.
    key('KEYCODE_DPAD_RIGHT', pause=2)
    card = [n for n in nodes() if n.get('focused') == 'true']
    left = bounds(card[0])[0] if card else -1
    check('discover on TV: next poster stays in view', left >= 0, f'{left} {focused()}')
    shot('discover-peek-next')
    key('KEYCODE_DPAD_DOWN', pause=1.5)
    check('discover on TV: back up to Details', focus_to('Details', 'UP', 6), str(focused()))
    time.sleep(1.5)
    found = nodes()
    button = [n for n in found if n.get('text') == 'Details']
    top = bounds(button[0])[1] if button else -1
    # Title, facts and overview take about the upper half; buttons stuck at the top edge mean the page did not scroll up.
    check('discover on TV: title shows above the buttons', top > screen_size(found)[1] * 0.3, f'{top} of {screen_size(found)}')


def swipe_cards():
    """Swipen from the spotlight: the arrow keys answer, up asks about a seen title, down puts it off, held down takes back."""
    step('swipe cards')
    if not check('Swipen beside Details', focus_to('Swipen', 'RIGHT', 4), str(focused())):
        return
    key('KEYCODE_DPAD_CENTER')
    rated = lambda n: wait_for(f'{n} Titel bewertet', 10)
    if not check('swipe on TV: a card shows', wait_for('Will ich', 30) and rated(0), str(texts()[:20])):
        return
    time.sleep(8)  # the model's cards and the scores
    shot('swipe-card')
    key('KEYCODE_DPAD_RIGHT', pause=1)
    check('swipe on TV: right counts', rated(1), str(texts()[:12]))
    key('KEYCODE_DPAD_LEFT', pause=1)
    check('swipe on TV: left counts', rated(2), str(texts()[:12]))
    sh('input', 'keyevent', '--duration', '1000', 'KEYCODE_DPAD_DOWN')
    check('swipe on TV: holding down takes back', rated(1), str(texts()[:12]))
    before = card_titles()
    key('KEYCODE_DPAD_DOWN', pause=1.5)
    check('swipe on TV: down brings the next card and rates nothing', card_titles() != before and rated(1), f'{before} -> {card_titles()}')
    key('KEYCODE_DPAD_UP', pause=1)
    check('swipe on TV: up asks', any(x.startswith('Wie fandest du') for x in texts()), str(texts()[:12]))
    shot('swipe-seen')
    key('KEYCODE_BACK', pause=1)
    check('swipe on TV: back closes only the question', find('Swipen') and rated(1), str(texts()[:12]))
    key('KEYCODE_DPAD_UP', 'KEYCODE_DPAD_RIGHT', pause=1)
    check('swipe on TV: seen and liked counts', rated(2), str(texts()[:12]))
    # --longpress holds for 400 ms, the app waits for 500 ms.
    sh('input', 'keyevent', '--duration', '1000', 'KEYCODE_DPAD_CENTER')
    if check('swipe on TV: holding OK opens Dein Geschmack', wait_for('Dein Geschmack', 8), str(texts()[:12])):
        check('swipe on TV: answers are listed', wait_for('Gesehen, gut', 5), str(texts()))
        shot('swipe-taste')
        key('KEYCODE_BACK', pause=2)
    key('KEYCODE_DPAD_CENTER', pause=4)
    check('swipe on TV: OK opens the details', find('Warum für dich') or find('Schon gesehen'), str(texts()[:12]))
    check('swipe on TV: the details show Rotten Tomatoes', wait_for('Rotten Tomatoes', 8), str(texts()[:12]))
    shot('title-scores')
    key('KEYCODE_BACK', pause=2)
    key('KEYCODE_BACK', pause=2)
    check('swipe on TV: back leads to Entdecken', shows(focused(), 'Swipen'), str(focused()))


def tour():
    """Screenshots of every TV screen for the design review. Nothing here fails the test."""
    step('screenshot tour')
    if not sidebar('Start'):
        return
    key('KEYCODE_DPAD_RIGHT', pause=2)
    shot('tour-01-home')
    key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', pause=1.5)
    shot('tour-02-home-rows')
    key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', pause=1.5)
    shot('tour-03-home-bottom')
    print(f'   bottom of home, focus stays in the page: {not in_sidebar(focused())}')
    key('KEYCODE_DPAD_UP', 'KEYCODE_DPAD_UP', 'KEYCODE_DPAD_UP', pause=1)
    key('KEYCODE_DPAD_CENTER', pause=5)
    shot('tour-04-detail')
    key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', pause=1.5)
    shot('tour-05-detail-scrolled')
    key('KEYCODE_BACK', pause=3)
    if sidebar('Filme'):
        shot('tour-06-movies')
        key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', pause=1.5)
        shot('tour-07-movies-scrolled')
        key('KEYCODE_BACK', pause=3)
    if sidebar('Serien'):
        key('KEYCODE_DPAD_CENTER', pause=5)
        shot('tour-08-series')
        for _ in range(6):
            key('KEYCODE_DPAD_DOWN', pause=1)
            if shows(focused(), 'Staffel'):
                break
        shot('tour-09-series-seasons')
        key('KEYCODE_DPAD_CENTER', pause=5)
        shot('tour-10-season')
        key('KEYCODE_BACK', pause=3)
        key('KEYCODE_BACK', pause=3)
        key('KEYCODE_BACK', pause=3)
    if sidebar('Suche'):
        shot('tour-11-search')
        sh('input', 'text', 'Dune')
        time.sleep(4)
        hide_keyboard(when_unknown=False)
        shot('tour-12-search-results')
    if sidebar('Entdecken'):
        shot('tour-discover')
    for label in ['Ordner', 'Downloads', 'Einstellungen']:
        if sidebar(label):
            shot(f'tour-{label.lower()}')
            if label == 'Einstellungen':
                if focus_to('Schreib uns', 'DOWN', 40):
                    key('KEYCODE_DPAD_CENTER', pause=3)
                    check('support hands over to the phone', find('Scanne den Code mit dem Handy und schreib uns dort.'))
                    shot('tour-support')
                    key('KEYCODE_BACK', pause=3)
                key('KEYCODE_BACK', pause=3)


if __name__ == '__main__':
    if login():
        home()
        christmas()
        if resume_arrival():
            back_home()
        series_detail()
        discover()
        swipe_cards()
        mpv_player()
        tour()
        performance()
        crash_report('android.intent.category.LEANBACK_LAUNCHER')
        app_update()
    check('app alive at the end', alive())
    finish()
