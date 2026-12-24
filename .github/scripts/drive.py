"""Phone smoke driver: logs in, opens every tab, plays titles and checks what the mock Jellyfin records.

The helpers at the top are shared with drive_tv.py. UI dumps are only taken while no video plays,
because uiautomator often fails to get an idle state during playback; the player state comes from /__report.
"""
import json, os, re, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET

PKG = 'io.mxgi.burrowcinema'
MOCK = 'http://127.0.0.1:8096'
SECOND = 10_000_000  # Jellyfin ticks
results = []


def tr(german, english):
    """The app's text in the language of the run: SHOT_LANG=en for an English device (store screenshots)."""
    return english if os.environ.get('SHOT_LANG') == 'en' else german


def sh(*args, timeout=30):
    try:
        return subprocess.run(['adb', 'shell', *args], capture_output=True, text=True, timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        return ''


def key(*names, pause=0.6):
    for name in names:
        sh('input', 'keyevent', name)
        time.sleep(pause)


def nodes():
    # A dump can fail while the screen animates (loading skeletons), so try a few times.
    for _ in range(3):
        sh('rm', '-f', '/sdcard/ui.xml')
        out = sh('uiautomator', 'dump', '/sdcard/ui.xml', timeout=25)
        if 'ERROR' in out:
            print(f'!! dump: {out.strip()[:120]}')
        try:
            found = list(ET.fromstring(sh('cat', '/sdcard/ui.xml')).iter('node'))
        except ET.ParseError:
            found = []
        if found:
            return found
        time.sleep(1)
    return []


def label(node):
    return node.get('text') or node.get('content-desc') or ''


def texts(found=None):
    return [label(n) for n in (nodes() if found is None else found) if label(n)]


def find(text, found=None):
    return [n for n in (nodes() if found is None else found) if text in (n.get('text'), n.get('content-desc'))]


def bounds(node):
    return tuple(map(int, re.findall(r'\d+', node.get('bounds'))))


def tap_at(x, y):
    sh('input', 'tap', str(int(x)), str(int(y)))


def tap(node):
    x1, y1, x2, y2 = bounds(node)
    tap_at((x1 + x2) / 2, (y1 + y2) / 2)


def tap_text(text, last=False):
    found = find(text)
    if not found:
        print(f'!! not found: {text}')
        return False
    tap(found[-1] if last else found[0])
    return True


def option(text, swipes=3):
    """An action of a title page behind Optionen: opens the options first when the action is not on screen."""
    found = find(text)
    if found:
        return found[0]
    button = find_scrolling('Optionen', swipes)
    if button is not None:
        tap(button)
        time.sleep(1)
    return find_scrolling(text, swipes)


def wait_for(text, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        if find(text):
            return True
        time.sleep(1)
    return False


def wait_for_any(choices, timeout=10):
    """For states that pass quickly: every look at the screen checks all of the texts."""
    end = time.time() + timeout
    while time.time() < end:
        shown = nodes()
        if any(find(text, shown) for text in choices):
            return True
    return False


def screen_size(found=None):
    found = nodes() if found is None else found
    return bounds(found[0])[2:] if found else (1080, 2400)


def swipe(up=True):
    w, h = screen_size()
    a, b = (h * 0.75, h * 0.3) if up else (h * 0.3, h * 0.75)
    sh('input', 'swipe', str(w // 2), str(int(a)), str(w // 2), str(int(b)), '400')
    time.sleep(1.5)


def landscape_center():
    """Middle of the screen in its current rotation (no UI dump: it fails while a video plays)."""
    size = re.search(r'cur=(\d+)x(\d+)', sh('dumpsys', 'window', 'displays'))
    w, h = map(int, size.groups()) if size else (2400, 1080)
    print(f'   screen {w}x{h}')
    return w / 2, h / 2


def scroll_top():
    for _ in range(4):
        swipe(up=False)


def diagnose():
    focus = re.findall(r'mCurrentFocus=.*', sh('dumpsys', 'window'))
    print(f'   focus: {focus[:1]}')
    try:
        log = subprocess.run(['adb', 'logcat', '-d', '-t', '400'], capture_output=True, text=True, timeout=30).stdout.splitlines()
    except subprocess.TimeoutExpired:
        log = []
    for line in [l for l in log if 'ReactNativeJS' in l or 'PictureInPicture' in l or 'ExoPlayer' in l][-12:]:
        print(f'   {line[:200]}')


def find_scrolling(text, swipes=6):
    """Scrolls down until the text is on screen. Returns its node or None."""
    for _ in range(swipes + 1):
        found = find(text)
        if found:
            return found[0]
        swipe(up=True)
    return None


def alive():
    return sh('pidof', PKG).strip() != ''


def keyboard_shown():
    """True or False from the input method dump, None when the dump format is unknown."""
    state = re.findall(r'(?:mInputShown|mIsInputViewShown)=(true|false)', sh('dumpsys', 'input_method'))
    return 'true' in state if state else None


def hide_keyboard(when_unknown=True):
    """Back closes the keyboard; without a keyboard it would leave the screen, so only press it when one is shown."""
    shown = keyboard_shown()
    if shown or (shown is None and when_unknown):
        key('KEYCODE_BACK', pause=1)


def report():
    try:
        with urllib.request.urlopen(f'{MOCK}/__report', timeout=10) as res:
            return json.load(res)
    except OSError:
        return {}


def wait_report(predicate, timeout=20):
    """Polls the mock report until predicate(report) is truthy; returns that value or None."""
    end = time.time() + timeout
    while time.time() < end:
        value = predicate(report())
        if value:
            return value
        time.sleep(1)
    return None


def reports(r, item, lists=('playing', 'progress')):
    return [e for name in lists for e in r.get(name, []) if e.get('ItemId') == item]


def max_position(r, item):
    return max([e.get('PositionTicks') or 0 for e in reports(r, item)], default=0)


def shot(name):
    """Screenshot for the report; smoke.sh also prints the shots into the log."""
    sh('screencap', '-p', '/sdcard/shot.png')
    try:
        subprocess.run(['adb', 'pull', '/sdcard/shot.png', f'smoke-shot-{name}.png'], capture_output=True, timeout=30)
    except subprocess.TimeoutExpired:
        print(f'!! screenshot {name} timed out')


def update_prompt(name=None):
    """The smoke APK is built as an old release, so the app offers the newest GitHub release at start."""
    if not wait_for('Update verfügbar', 15):
        return check('update prompt at start', False, must=False)
    check('update prompt at start', True)
    if name:
        shot(name)
    later = next((n for n in nodes() if label(n).lower() == 'später'), None)
    if later is not None:
        tap(later)
    time.sleep(1)
    check('update prompt closed with Später', not find('Update verfügbar'))


def check(name, ok, detail='', must=True):
    results.append((name, bool(ok), must))
    print(f"{'ok  ' if ok else ('FAIL' if must else 'WARN')} {name}{f' ({detail})' if detail else ''}", flush=True)
    if must and not ok:
        diagnose()
    return bool(ok)


def finish():
    failed = [name for name, ok, must in results if must and not ok]
    print(f'== {len(results) - len(failed)} of {len(results)} checks passed', flush=True)
    for name in failed:
        print(f'   failed: {name}')
    sys.exit(1 if failed else 0)


def step(title):
    print(f'\n== {title}, alive: {alive()}', flush=True)


# ---------------------------------------------------------------- phone flow

TABS = ['Bibliothek', 'Entdecken', 'Auslosung', 'Ordner', 'Downloads']
TAB_BAR = 'Downloads'  # the last tab label; visible whenever the tab bar is


def open_search():
    """The Entdecken tab, scrolled up to its search field (the tab keeps where it was scrolled to)."""
    tap_text('Entdecken', last=True)
    time.sleep(3)
    for _ in range(8):
        if find('Neu, beliebt und passend zu dir'):  # the header right above the search field
            return
        swipe(up=False)


def to_tabs():
    """Back until the tab bar is visible."""
    for _ in range(6):
        if find(TAB_BAR):
            return True
        key('KEYCODE_BACK', pause=2)
    return check('back to the tab bar', find(TAB_BAR))


def show_controls(target):
    """Taps an empty spot of the player until the control with the label is visible. Returns its node."""
    for _ in range(3):
        found = nodes()
        match = find(target, found)
        if target == 'Position':  # adjustable views may report as SeekBar with the value in their description
            match = match or [n for n in found if n.get('class') == 'android.widget.SeekBar' or label(n).startswith('Position')]
        if match:
            return match[0]
        print(f'   {target} not in {texts(found)[:25]}')
        w, h = screen_size(found)
        tap_at(w * 0.25, h * 0.35)
        time.sleep(1.5)
    return None


def toggle_play(item, want_paused, since):
    """Taps the play button in the middle of the player (the first tap may only show the controls).
    No UI dump here: a playing video never lets uiautomator see an idle screen."""
    match = lambda r: any(e['IsPaused'] == want_paused and e['at'] >= since for e in reports(r, item, ('progress',)))
    x, y = landscape_center()
    for _ in range(3):  # quicker than the 4 s auto hide, or the next tap only shows the controls again
        tap_at(x, y)
        if wait_report(match, 2):
            return True
    return False


def pause(item, since):
    """Pauses with the media key, else with the pause button. True once the mock saw IsPaused."""
    key('KEYCODE_MEDIA_PAUSE')
    paused = lambda r: any(e['IsPaused'] and e['at'] >= since for e in reports(r, item, ('progress',)))
    # Phones have no focused view in touch mode, so Android may not hand media keys to the app.
    if check(f'{item}: media key pause reports IsPaused', wait_report(paused, 5), must=False):
        return True
    return check(f'{item}: pause button reports IsPaused', toggle_play(item, True, since))


def close_player(item):
    """Back until the mock got Stopped for the item (an open panel or the controls may take one press each)."""
    for _ in range(4):
        key('KEYCODE_BACK', pause=1)
        if wait_report(lambda r: reports(r, item, ('stopped',)), 5):
            return check(f'{item}: stopped after back', True)
    return check(f'{item}: stopped after back', False)


def play(item, name):
    """Opens the title from the library tab and presses Abspielen. Returns the start time in ms."""
    tap_text('Bibliothek', last=True)
    time.sleep(3)
    scroll_top()
    node = find_scrolling(name)
    if not check(f'{name} found in the library', node is not None):
        return None
    tap(node)
    time.sleep(4)
    since = int(time.time() * 1000)
    if not check(f'{name}: Abspielen', tap_text('Abspielen')):
        return None
    return since


def allow_notifications():
    for allow in ['Allow', 'Zulassen']:  # Android asks for notifications right after the login
        if find(allow):
            tap_text(allow)
            time.sleep(2)


def demo_mode():
    """Demo ansehen on the login screen: the made-up library without a server, then Demo beenden back to the login."""
    step('demo mode')
    if not check('login offers Demo ansehen', tap_text('Demo ansehen')):
        return
    time.sleep(5)
    allow_notifications()
    check('demo signed in', wait_for(TAB_BAR, 30))
    check('demo home shows Weiterschauen', wait_for('Weiterschauen', 15))
    shot('demo-home')
    tap_text('Bibliothek', last=True)
    time.sleep(3)
    node = find_scrolling('Fuchsbau')
    if check('demo library has Fuchsbau', node is not None):
        tap(node)
        check('demo detail offers Abspielen', wait_for('Abspielen', 10))
        shot('demo-detail')
        to_tabs()
    tap_text('Bibliothek', last=True)
    time.sleep(3)
    scroll_top()
    tap_text('Einstellungen')
    time.sleep(3)
    end = find_scrolling('Demo beenden', 6)
    if check('settings offer Demo beenden', end is not None):
        tap(end)
    check('back at the login after the demo', wait_for('Benutzername', 15))


def support_chat():
    """Hilfe und Support on the login screen: write a message without being signed in and see the answer."""
    step('support chat')
    if not check('login offers Hilfe und Support', find_scrolling('Hilfe und Support', 3) is not None):
        return
    tap_text('Hilfe und Support')
    if check('support chat greets', wait_for('Hallo! Wobei können wir helfen?', 10)):
        field = next((n for n in nodes() if n.get('class') == 'android.widget.EditText'), None)
        if check('support chat has a message field', field is not None):
            tap(field)
            time.sleep(1)
            sh('input', 'text', 'Testnachricht')
            time.sleep(1)
            shot('support-typing')
            tap_text('Senden')
            for _ in range(2):  # Android's question about notifications can come late and covers the answer
                time.sleep(2)
                allow_notifications()
            check('support answer shown', wait_for('Danke, wir schauen nach', 10))
            check('support message sent once', len(report().get('supportMessages', [])) == 1, str(report().get('supportMessages')))
            hide_keyboard()
            shot('support-answer')
    tap_text('Zurück')
    check('back at the login after the support chat', wait_for('Benutzername', 10))


def login_and_tabs():
    update_prompt()
    support_chat()
    demo_mode()
    for index, value in enumerate(['http://10.0.2.2:8096', 'max', 'secret']):
        fields = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
        tap(fields[index])
        time.sleep(0.5)
        sh('input', 'text', value)
        time.sleep(0.3)
        hide_keyboard()  # so the next field is visible
        time.sleep(1)
    check('login form has Mit Quick Connect anmelden', find('Mit Quick Connect anmelden'), must=False)
    tap_text('Anmelden', last=True)
    time.sleep(10)
    for allow in ['Allow', 'Zulassen']:  # Android asks for notifications right after the login
        if find(allow):
            tap_text(allow)
            time.sleep(2)
    step('after login')
    check('signed in', wait_for(TAB_BAR, 30))

    for tab in TABS:
        tap_text(tab, last=True)
        time.sleep(5)
        for allow in ['Allow', 'Zulassen']:  # notification permission dialog
            if find(allow):
                tap_text(allow)
                time.sleep(2)
        step(f'tab {tab}')
        print(texts()[:20])
    check('app alive after all tabs', alive())


def discover():
    """Entdecken (mock TMDB and model): personal rows, the model's picks as hero, the library title left out,
    the title page and Nicht interessiert."""
    tap_text('Entdecken', last=True)
    time.sleep(6)
    step('discover')
    check('discover: model picks as hero', wait_for('Spannend wie Sicario, nur kälter', 20), str(texts()[:20]))
    shot('discover')
    seen = []
    for _ in range(6):
        seen += texts()
        swipe(up=True)
    for _ in range(8):
        if find('Ansehen'):
            break
        swipe(up=False)
    check('discover hero shows facts from the details', 'FSK 12' in seen, str(seen[:40]))
    for row in ['Für dich ausgesucht', 'Weil du Arrival mochtest', 'Top 10 diese Woche']:
        check(f'discover row {row}', row in seen, str(seen[:40]))
    check('discover leaves out what is in the library', 'Wüstenplanet' not in seen)
    r = report()
    check('discover asked TMDB', len(r.get('tmdbRequests', [])) >= 5, str(len(r.get('tmdbRequests', []))))
    llm = r.get('llmRequests', [])
    check('model ran two rounds with tools', len(llm) == 2 and llm[0]['tools'] == 6, str(llm))
    if not check('discover: open the hero', tap_text('Ansehen')):
        return
    time.sleep(5)
    step('discover title')
    check('title page says why', wait_for('Warum für dich', 10), str(texts()[:20]))
    shot('discover-title')
    if not check('title page offers Nicht interessiert', find_scrolling('Nicht interessiert', 4) is not None):
        return to_tabs()
    tap_text('Nicht interessiert')
    time.sleep(3)
    check('hidden title leaves the hero', not find('Spannend wie Sicario, nur kälter'), str(texts()[:20]))
    to_tabs()


def youtube_starts():
    log = subprocess.run(['adb', 'logcat', '-d'], capture_output=True, text=True, timeout=30).stdout
    return sum('START u0' in line and 'youtube' in line for line in log.splitlines())


def opens_trailer(press):
    """Presses Trailer, checks that Android got the YouTube link and comes back to the app."""
    before = youtube_starts()
    press()
    time.sleep(4)
    check('Trailer opens YouTube', youtube_starts() > before)
    print(f"   in front: {re.findall(r'mCurrentFocus=.*', sh('dumpsys', 'window'))[:1]}")
    sh('am', 'start', '-n', f'{PKG}/.MainActivity')
    time.sleep(3)


def rated(count):
    return wait_for(f'{count} Titel bewertet', 10)


def card_titles():
    """The cards on screen: every overview in the mock starts with the title."""
    return [m for x in texts() for m in re.findall(r'([^,]+): ein ausgedachter Titel', x)]


def swipe_cards():
    """Swipen from the button on Entdecken: buttons, a real swipe, undo, Schon gesehen and Dein Geschmack."""
    tap_text('Entdecken', last=True)
    time.sleep(3)
    scroll_top()
    step('swipe cards')
    if not check('Entdecken offers Swipen', tap_text('Swipen')):
        return
    if not check('swipe: a card shows', wait_for('Will ich sehen', 30) and rated(0), str(texts()[:20])):
        return to_tabs()
    asked = wait_report(lambda r: len(r.get('llmRequests', [])) >= 4, 30)
    check('swipe: the model is asked for cards', asked, str(len(report().get('llmRequests', []))))
    time.sleep(3)
    check('swipe: a card has scores', find('Rotten Tomatoes') or find('TMDB'), str(texts()[:20]))
    check('swipe: leaves out hidden titles', not find('Kaltfront'))
    shot('swipe-card')
    check('swipe: Will ich counts', tap_text('Will ich sehen') and rated(1), str(texts()[:12]))
    w, h = screen_size()
    sh('input', 'swipe', str(int(w * 0.75)), str(h // 2), str(int(w * 0.1)), str(h // 2), '300')
    check('swipe: a swipe to the left counts', rated(2), str(texts()[:12]))
    check('swipe: undo takes it back', tap_text('Rückgängig') and rated(1), str(texts()[:12]))
    for how, later in (('the button', lambda: tap_text('Weiß nicht')), ('a swipe down', lambda: sh('input', 'swipe', str(w // 2), str(int(h * 0.4)), str(w // 2), str(int(h * 0.75)), '300'))):
        before = card_titles()
        later()
        time.sleep(1.5)
        check(f'swipe: {how} for Weiß nicht brings the next card and rates nothing', card_titles() != before and rated(1), f'{before} -> {card_titles()}')
    if check('swipe: Schon gesehen asks', tap_text('Schon gesehen') and wait_for('Nicht gut', 8), str(texts()[:12])):
        shot('swipe-seen')
        check('swipe: the answer counts', tap_text('Gut') and rated(2), str(texts()[:12]))
    if check('swipe: Dein Geschmack opens', tap_text('Dein Geschmack') and wait_for('Zuletzt bewertet', 10), str(texts()[:12])):
        check('swipe: all answers are listed', find('Will ich') and find('Gesehen, gut') and find('Weiß nicht'), str(texts()))
        shot('swipe-taste')
    key('KEYCODE_BACK', pause=2)
    key('KEYCODE_BACK', pause=2)
    check('swipe: back leads to Entdecken', find('Swipen') and find(TAB_BAR), str(texts()[:12]))
    tap_text('Ordner', last=True)
    check('swipe: the title is in the folder', wait_for('Will ich sehen', 8), str(texts()[:12]))
    to_tabs()


def folder_sheets():
    tap_text('Bibliothek', last=True)
    time.sleep(3)
    node = find_scrolling('Dune')
    if not check('Dune found for the folder sheets', node is not None):
        return
    tap(node)
    time.sleep(5)
    step('detail Dune')
    # Bottom sheets: add the open title to a new folder, then open the folder actions.
    tap(option('Zu Ordner hinzufügen'))
    # The sheet slides in; on a slow emulator its name field can take a while, so wait for it.
    for _ in range(10):
        field = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
        if field:
            break
        time.sleep(1)
    check('new folder field in the sheet', bool(field), str(texts()[:12]))
    if field:
        tap(field[0])
        time.sleep(0.5)
        sh('input', 'text', 'Filmabend')
        sh('input', 'keyevent', '66')  # Enter submits and creates the folder
        wait_for('Filmabend', 5)
        time.sleep(1)
    key('KEYCODE_BACK', pause=2)  # close the sheet
    key('KEYCODE_BACK', pause=2)  # back to the library
    tap_text('Ordner', last=True)
    time.sleep(4)
    check('folder Filmabend created', tap_text('Filmabend'))
    time.sleep(4)
    check('folder actions sheet', tap_text('Ordner Aktionen') and wait_for('Umbenennen', 5))
    check('share action in the folder actions', 'Teilen' in texts())
    check('rename sheet', tap_text('Umbenennen') and alive())
    time.sleep(3)
    key('KEYCODE_BACK', pause=2)  # close the sheet
    to_tabs()


def home_rows():
    tap_text('Bibliothek', last=True)
    time.sleep(4)
    scroll_top()  # the tab keeps the scroll position from looking for Dune
    seen = set()
    for _ in range(3):
        seen |= set(texts())
        swipe(up=True)
    for title in ['Weiterschauen', 'Nächste Folgen', 'Zuletzt hinzugefügt: Filme']:
        check(f'home row {title}', title in seen)
    for _ in range(4):
        swipe(up=False)


def genre_filter():
    """Library genre filter: Science Fiction leaves Dune and Arrival."""
    tap_text('Bibliothek', last=True)
    time.sleep(3)
    scroll_top()
    if not check('genre picker', find_scrolling('Genre', 3) is not None and tap_text('Genre')):
        return
    time.sleep(2)
    check('genre list', tap_text('Science Fiction'))
    time.sleep(4)
    # The home rows above the grid ignore the filter, so the count in the header tells: Dune and Arrival.
    scroll_top()  # the count sits in the header at the top
    check('genre filter shows 2 titles', wait_for('2 Titel', 8), str(texts()[:12]))
    if find_scrolling('Genre', 3) is not None and tap_text('Genre'):
        time.sleep(2)
        tap_text('Alle Genres')
        time.sleep(3)


def direct_play():
    """Dune: direct play, intro skip, pause, subtitles, stop, resume and watched."""
    since = play('m0', 'Dune')
    if since is None:
        return False
    started = wait_report(lambda r: max_position(r, 'm0') >= 5 * SECOND, 30)
    check('m0: plays (position at least 5 s)', started, f"max {max_position(report(), 'm0')}")
    ranged = [s for s in report().get('streamRequests', []) if s['path'] == '/Videos/m0/stream' and s['status'] == 206]
    check('m0: range request answered with 206', ranged, must=False)  # see check_report.py
    if not started:
        close_player('m0')
        return False

    pause('m0', since)
    skip = show_controls('Intro überspringen')
    if check('m0: Intro überspringen visible', skip is not None):
        tap(skip)
        check('m0: skip intro reports position at least 20 s', wait_report(lambda r: max_position(r, 'm0') >= 20 * SECOND, 8))

    panel = show_controls('Untertitel')
    if check('m0: Untertitel panel button', panel is not None):
        tap(panel)
        time.sleep(2)
        check('m0: choose Deutsch', tap_text('Deutsch'))
        check('m0: subtitle file requested', wait_report(lambda r: r.get('subtitleRequests'), 10))

    close_player('m0')
    check('m0: detail shows Fortsetzen', wait_for('Fortsetzen', 8))
    tap_text('Als gesehen markieren')
    check('m0: marked as watched', wait_report(lambda r: 'm0' in r.get('played', []), 8))
    # Seen and not rated: the detail page asks for stars.
    check('m0: asks for a rating', wait_for('Du hast Dune gesehen. Wie fandest du ihn?', 8))
    tap_text('4 von 5 Sternen')
    check('m0: rated with 4 stars', wait_report(lambda r: r.get('ratings', {}).get('m0') == 8, 8))
    check('m0: rating label', wait_for('Sehr gut', 5))
    return True


def transcode():
    """Her: transcode only, HLS from the mock, ActiveEncodings deleted after stopping."""
    since = play('m2', 'Her')
    if since is None:
        return
    check('m2: plays as Transcode', wait_report(lambda r: any(e['PlayMethod'] == 'Transcode' for e in reports(r, 'm2', ('playing',))), 25))
    time.sleep(12)
    close_player('m2')
    hls = [s['path'] for s in report().get('streamRequests', []) if s['kind'] == 'hls' and s['path'].startswith('/Videos/m2/')]
    check('m2: m3u8 requested', any(p.endswith('.m3u8') for p in hls))
    check('m2: ts segments requested', any(p.endswith('.ts') for p in hls))
    check('m2: transcode stopped on the server', wait_report(lambda r: r.get('activeEncodingsDeleted', 0) >= 1, 5))
    to_tabs()


def fallback():
    """Sicario: the direct stream is broken, the app renegotiates with EnableDirectPlay false."""
    if play('m4', 'Sicario') is None:
        return
    retried = lambda r: any(p['ItemId'] == 'm4' and p['EnableDirectPlay'] is False for p in r.get('playbackInfo', []))
    check('m4: second PlaybackInfo without direct play', wait_report(retried, 30))
    check('m4: plays after the fallback', wait_report(lambda r: max_position(r, 'm4') >= 5 * SECOND, 30))
    close_player('m4')
    to_tabs()


def mpv_player():
    """Whiplash: an XviD AVI, negotiated for mpv and played directly, without a transcode."""
    if play('m5', 'Whiplash') is None:
        return
    for_mpv = lambda r: any(p['ItemId'] == 'm5' and p.get('Profile') == 'Burrow Cinema mpv' for p in r.get('playbackInfo', []))
    check('m5: PlaybackInfo with the mpv profile', wait_report(for_mpv, 20))
    check('m5: plays in mpv', wait_report(lambda r: max_position(r, 'm5') >= 5 * SECOND, 30), str(max_position(report(), 'm5')))
    check('m5: direct play, no transcode', all(e['PlayMethod'] == 'DirectPlay' for e in reports(report(), 'm5', ('playing',))))
    shot('mpv-player')
    close_player('m5')
    to_tabs()


def up_next():
    """Severance: season page, episode 2, seek to 85 %, Up Next starts episode 3."""
    # Through search: on the library tab the first Severance is the episode card in Nächste Folgen.
    open_search()
    node = None
    fields = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
    if fields:
        tap(fields[0])
        time.sleep(0.5)
        sh('input', 'text', 'Severance')
        time.sleep(4)
        hide_keyboard()
        time.sleep(1)
        node = next((n for n in find('Severance') if n.get('class') != 'android.widget.EditText'), None)
    if not check('Severance found', node is not None):
        return
    tap(node)
    time.sleep(4)
    if not check('season Staffel 1', find_scrolling('Staffel 1', 3) is not None and tap_text('Staffel 1')):
        return
    time.sleep(4)
    found = texts()
    swipe(up=True)  # the rating card pushes the last episode below the fold
    found += texts()
    swipe(up=False)
    check('season shows three episodes', all(t in found for t in ['Gute Nachrichten', 'Halbe Loop', 'Im Takt']), str(found[:20]))
    if not tap_text('Halbe Loop'):
        return
    time.sleep(4)
    since = int(time.time() * 1000)
    if not check('e2: Abspielen', tap_text('Abspielen')):
        return
    if not check('e2: plays', wait_report(lambda r: reports(r, 'e2', ('playing',)), 25)):
        return
    pause('e2', since)
    bar = show_controls('Position')
    if check('e2: seek bar Position', bar is not None):
        x1, y1, x2, y2 = bounds(bar)
        tap_at(x1 + (x2 - x1) * 0.85, (y1 + y2) / 2)
        time.sleep(2)
        tap_at(*landscape_center())  # play, the controls stay visible while paused
        check('e2: stopped before the next episode', wait_report(lambda r: reports(r, 'e2', ('stopped',)), 30), must=False)
        check('e3: starts through Up Next', wait_report(lambda r: reports(r, 'e3', ('playing',)), 25))
        close_player('e3')
        episode_release()
    else:
        close_player('e2')
    to_tabs()


def arr_status():
    """Radarr (mock): Interstellar downloads; the search badge and the detail card show the live progress."""
    open_search()
    if find('Suche löschen'):  # the search tab still holds Severance from the Up Next step
        tap_text('Suche löschen')
        time.sleep(1)
    fields = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
    if not check('search field for Radarr', bool(fields)):
        return
    tap(fields[0])
    time.sleep(0.5)
    sh('input', 'text', 'Interstellar')
    time.sleep(5)
    hide_keyboard()
    time.sleep(1)
    check('search badge shows the download', find_scrolling('Lädt 42 %', 3) is not None)
    node = next((n for n in find('Interstellar') if n.get('class') != 'android.widget.EditText'), None)
    if not check('Interstellar in the Radarr results', node is not None):
        return
    tap(node)
    time.sleep(5)
    step('detail Interstellar')
    # The status box fades in once Radarr answered; wait for it instead of reading the screen once.
    shown = wait_for('Lädt 42 %', 10)
    found = texts()
    check('detail card shows the download', shown, str(found[:20]))
    check('detail card shows time and size', any(t.startswith('noch 5 Min.') for t in found))
    queue = [p for p in report().get('radarrRequests', []) if p.endswith('/queue/details')]
    check('Radarr queue polled', len(queue) >= 2, str(len(queue)))
    if check('detail offers the trailer', find_scrolling('Trailer', 2) is not None):
        opens_trailer(lambda: tap_text('Trailer'))
    change_profile()
    to_tabs()


def play_on_demand():
    """Oppenheimer is in neither Radarr nor Jellyfin: one press on Abspielen requests it On Demand with the profile
    for this screen, the status box follows it, and the player starts by itself once Jellyfin has the film."""
    open_search()
    if find('Suche löschen'):
        tap_text('Suche löschen')
        time.sleep(1)
    fields = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
    if not check('search field for Oppenheimer', bool(fields)):
        return
    tap(fields[0])
    time.sleep(0.5)
    sh('input', 'text', 'Oppenheimer')
    time.sleep(5)
    hide_keyboard()
    time.sleep(1)
    check('Radarr results without Nicht geladen', not find('Nicht geladen'), str(texts()[:20]))
    node = next((n for n in find('Oppenheimer') if n.get('class') != 'android.widget.EditText'), None)
    if not check('Oppenheimer in the Radarr results', node is not None):
        return
    tap(node)
    time.sleep(5)
    step('detail Oppenheimer')
    found = texts()
    check('Abspielen before the film is in Jellyfin', 'Abspielen' in found, str(found[:20]))
    check('line with the defaults', any('On Demand' in t and 'HD-1080p' in t for t in found), str(found[:20]))
    check('rarer actions behind Optionen', 'Optionen' in found and 'Andere Wahl' not in found, str(found[:20]))
    if not check('Oppenheimer: Abspielen', tap_text('Abspielen')):
        return
    check('status box after the press', wait_for_any(('Wird gesucht', 'Wird bereitgestellt', 'Wird in Jellyfin aufgenommen'), 10))
    adds = report().get('radarrAdds', [])
    check('added On Demand with the phone profile and searched', adds[:1] == [{'tmdbId': 872585, 'qualityProfileId': 2, 'tags': [], 'search': True}], str(adds))
    check('player starts by itself once Jellyfin has it', wait_report(lambda r: reports(r, 'm7', ('playing',)), 40))
    close_player('m7')
    to_tabs()


def change_profile():
    """Interstellar is in Radarr but not in Jellyfin: Andere Wahl under Optionen switches its profile (the list opens on Ändern)."""
    button = option('Andere Wahl')
    if not check('detail offers Andere Wahl for a movie already in Radarr', button is not None):
        return
    tap(button)
    if not check('Andere Wahl shows the chosen profile', wait_for('Ändern', 8)):
        return
    tap_text('Ändern')
    if not check('profile list lists HD-1080p', wait_for('HD-1080p', 8)):
        return
    tap_text('HD-1080p')
    time.sleep(0.5)
    tap_text('Abspielen', last=True)
    check('Radarr got the new profile', wait_report(lambda r: 2 in r.get('radarrProfiles', []), 8))
    check('Radarr searches again', any(c.get('name') == 'MoviesSearch' for c in report().get('radarrCommands', [])))


def downloads_tab():
    """The Downloads tab lists the Radarr queue with progress and the history."""
    tap_text('Downloads', last=True)
    time.sleep(5)
    step('tab Downloads')
    found = texts()
    check('downloads tab shows the queue', 'Interstellar' in found and 'Lädt 42 %' in found, str(found[:20]))
    if tap_text('Verlauf'):
        time.sleep(3)
        check('downloads history shows the grab', wait_for('Gefunden, Download gestartet', 8))


def library_requests():
    """Titles in Jellyfin keep the request button: Dune switches its Radarr profile, Severance requests season 2."""
    tap_text('Bibliothek', last=True)
    time.sleep(3)
    scroll_top()
    node = find_scrolling('Dune')
    if not check('Dune found in the library', node is not None):
        return
    tap(node)
    time.sleep(4)
    check('Dune shows Rotten Tomatoes from Radarr', find('92 %') and find('Rotten Tomatoes'), str(texts()[:12]))
    button = option('Profil ändern')
    if check('Dune in Jellyfin offers Profil ändern', button is not None):
        tap(button)
        if check('Dune profile sheet lists HD-1080p', wait_for('HD-1080p', 8)):
            tap_text('HD-1080p')
            time.sleep(0.5)
            check('request sheet offers On Demand and Download', find('On Demand') and find('Download'))
            tap_text('Download', last=True)
            time.sleep(0.5)
            tap_text('Profil ändern und suchen')
            tagged = lambda r: any('download' in t for t in r.get('radarrTags', []))
            check('Dune gets the download tag', wait_report(tagged, 8), str(report().get('radarrTags')))
            searched = lambda r: any(c.get('name') == 'MoviesSearch' and 8 in c.get('movieIds', []) for c in r.get('radarrCommands', []))
            check('Radarr searches Dune again', wait_report(searched, 8))
            # Right after the search Radarr grabbed a release that is not in the queue yet: no stale "Noch nicht gefunden".
            scroll_top()
            check('Dune shows Release gefunden after the search', wait_for('Release gefunden', 15), str(texts()[:20]))
            dune_release()
            delete_file('Dune (2010) Bluray-1080p.mkv', 'radarrDeleted', 80)
    to_tabs()

    open_search()
    if find('Suche löschen'):
        tap_text('Suche löschen')
        time.sleep(1)
    fields = [n for n in nodes() if n.get('class') == 'android.widget.EditText']
    if not fields:
        return check('search field for Severance', False)
    tap(fields[0])
    time.sleep(0.5)
    sh('input', 'text', 'Severance')
    time.sleep(4)
    hide_keyboard()
    time.sleep(1)
    node = next((n for n in find('Severance') if n.get('class') != 'android.widget.EditText'), None)
    if not check('Severance found for the season request', node is not None):
        return
    tap(node)
    time.sleep(4)
    check('Severance shows Rotten Tomatoes from Jellyfin', find('96 %'), str(texts()[:12]))
    card = find_scrolling('Staffel 2', 4)
    if not check('Severance shows season 2 from Sonarr', card is not None):
        return
    # The label sits below the card and loads with the Sonarr seasons; with fewer buttons it can end just off screen.
    check('season 2 is marked Nicht angefragt', wait_for('Nicht angefragt', 5) or find_scrolling('Nicht angefragt', 1) is not None)
    again = find_scrolling('Staffel 2', 2)
    card = card if again is None else again
    tap(card)
    if not check('season sheet offers Staffel anfragen', wait_for('Staffel anfragen', 8)):
        return
    tap_text('Staffel anfragen')
    season = lambda r: any(c.get('name') == 'SeasonSearch' and c.get('seasonNumber') == 2 for c in r.get('sonarrCommands', []))
    check('Sonarr searches season 2', wait_report(season, 8))
    check('season 2 shows Release gefunden', wait_for('Release gefunden', 15), str(texts()[:20]))
    series_episode_request()
    series_release()
    to_tabs()


def series_episode_request():
    """Severance's request button picks single episodes: episode 1 of season 2 gets monitored and searched."""
    scroll_top()
    button = option('Anfragen')
    if not check('Severance offers Anfragen for the series', button is not None):
        return
    tap(button)
    if not check('series sheet offers Folgen wählen', wait_for('Folgen wählen', 8)):
        return
    tap_text('Folgen wählen')
    time.sleep(1)
    tap_text('Staffel 2', last=True)
    episode = 'F1 · Neue Folge 1'
    if not check('season 2 lists its episodes', wait_for(episode, 8) or find_scrolling(episode, 3) is not None, str(texts()[:20])):
        return
    tap_text(episode)
    time.sleep(0.5)
    tap_text('Jetzt anfragen')
    searched = lambda r: any(c.get('name') == 'EpisodeSearch' and c.get('episodeIds') == [201] for c in r.get('sonarrCommands', []))
    check('Sonarr monitors and searches episode 1 of season 2', wait_report(searched, 8) and [201] in report().get('sonarrEpisodes', []))


def sort_and_filter(best, newest):
    """Neueste puts the newer release first, the language filter Deutsch leaves only the German one."""
    order = lambda: [t for t in texts() if t in (best, newest)]
    check('releases start in the recommended order', order()[:1] == [best], str(order()))
    tap_text('Neueste')
    time.sleep(1)
    check('Neueste sorts the newest release first', order()[:1] == [newest], str(order()))
    tap_text('Deutsch')
    time.sleep(1)
    check('language filter Deutsch hides the English release', order() and newest not in order(), str(order()))


def pick_release(title, newest=None):
    """Opens the release list of the open request sheet and picks the release with this title."""
    wait_for('Bereitstellung', 8)  # the button is enabled once the profiles are there
    time.sleep(1)
    tap_text('Version wählen', last=True)  # the episode page has a button of that name behind the sheet
    if not check(f'release list shows {title}', wait_for(title, 15) or find_scrolling(title, 3) is not None, str(texts()[:20])):
        return False
    found = texts()
    check('release shows quality, size and languages', all(t in found for t in ('Bluray-1080p', '12.0 GB', 'Deutsch, Englisch')), str(found[:30]))
    check('rejected release shows why', find_scrolling('Not wanted in profile', 3) is not None)
    if newest:
        scroll_top()
        sort_and_filter(title, newest)
    tap(find_scrolling(title, 3))
    time.sleep(0.5)
    return tap_text('Diese Version laden')


def delete_file(name, key, file_id):
    """Dateien on the open detail page: the file is listed, chosen and deleted after the confirmation."""
    scroll_top()
    button = option('Dateien')
    if not check('detail offers Dateien', button is not None, str(texts()[:20])):
        return
    # The status above the buttons can change right after the grab and move Dateien; tap again if the sheet did not open.
    for _ in range(2):
        tap(option('Dateien'))
        if wait_for(name, 10):
            break
    if not check(f'files sheet lists {name}', wait_for(name, 2), str(texts()[:20])):
        return key_back()
    tap_text(name)
    time.sleep(0.5)
    tap_text('1 löschen')
    time.sleep(0.5)
    if check('delete asks for confirmation', tap_text('Wirklich 1 Datei löschen?')):
        check(f'{key} gets file {file_id}', wait_report(lambda r: file_id in r.get(key, []), 8), str(report().get(key)))


def key_back():
    key('KEYCODE_BACK', pause=2)


def episode_release():
    """The page of episode 2 (the player returns there) offers its own interactive search; the picked release is grabbed in Sonarr."""
    time.sleep(2)
    button = option('Version wählen')
    if not check('episode page offers Version wählen', button is not None, str(texts()[:20])):
        return
    tap(button)
    if not check('episode sheet offers Folge neu suchen', wait_for('Folge neu suchen', 10), str(texts()[:20])):
        return
    if pick_release('Severance.E102.German.DL.1080p.BluRay.x264'):
        grabbed = lambda r: 'Severance.E102-de' in r.get('sonarrGrabs', [])
        check('Sonarr grabs the picked release of episode 2', wait_report(grabbed, 8), str(report().get('sonarrGrabs')))
    delete_file('Season 01/Severance S01E02 Bluray-1080p.mkv', 'sonarrDeleted', 1002)


def dune_release():
    """Interactive search for Dune: the picked release is sent to Radarr."""
    scroll_top()
    button = option('Profil ändern')
    if not check('Dune offers Profil ändern again', button is not None):
        return
    tap(button)
    if wait_for('Version wählen', 8) and pick_release('Dune.2010.German.DL.1080p.BluRay.x264', 'Dune.2010.2160p.WEB-DL.DDP5.1'):
        check('Radarr grabs the picked Dune release', wait_report(lambda r: 'Dune.2010-de' in r.get('radarrGrabs', []), 8), str(report().get('radarrGrabs')))


def series_release():
    """Interactive search for all of Severance: each season is searched, the picked season 2 pack is grabbed."""
    scroll_top()
    button = option('Anfragen')
    if not check('Severance offers Anfragen again', button is not None):
        return
    tap(button)
    updates = len(report().get('sonarrSeasons', []))
    if wait_for('Version wählen', 8) and pick_release('Severance.S02.German.DL.1080p.BluRay.x264'):
        grabbed = lambda r: 'Severance.S02-de' in r.get('sonarrGrabs', [])
        check('Sonarr grabs the picked season 2 release', wait_report(grabbed, 8), str(report().get('sonarrGrabs')))
        seasons = report().get('sonarrSeasons', [])[updates:]
        check('season 2 is monitored before the grab', any(2 in s for s in seasons), str(seasons))


def settings():
    tap_text('Bibliothek', last=True)
    time.sleep(3)
    scroll_top()  # the gear sits in the header, which the Dune step scrolled away
    check('settings gear on the library', tap_text('Einstellungen'))  # the gear's label
    time.sleep(4)
    check('settings card Wiedergabe', find_scrolling('Wiedergabe', 3) is not None)
    field = find_scrolling('TV Code', 8)
    if not check('settings card TV verbinden', field is not None):
        return
    tap(field)
    time.sleep(0.5)
    sh('input', 'text', '482913')
    time.sleep(0.5)
    hide_keyboard()
    tap_text('Verbinden')
    check('TV code authorized', wait_report(lambda r: '482913' in r.get('authorizedCodes', []), 8))
    app_update()


def app_update():
    """The smoke APK has no release number, so the newest GitHub release counts as an update (needs internet)."""
    button = find_scrolling('Nach Updates suchen', 12)
    if not check('settings card App Update', button is not None):
        return
    tap(button)
    install = None
    for _ in range(20):
        time.sleep(1)
        install = next((n for n in nodes() if re.fullmatch(r'Version \d+ installieren', label(n))), None)
        if install is not None:
            break
    if not check('update found on GitHub', install is not None, must=False):
        return
    tap(install)
    focus = ''
    for _ in range(60):
        time.sleep(2)
        focus = ''.join(re.findall(r'mCurrentFocus=.*', sh('dumpsys', 'window')))
        if 'packageinstaller' in focus:
            break
    # Either the install dialog or Android's question to allow installs from Burrow Cinema.
    check('APK downloaded and handed to the Android installer', 'packageinstaller' in focus, focus, must=False)
    # Without the installer in front (e.g. no download), back would close the app itself.
    if 'packageinstaller' in focus:
        key('KEYCODE_BACK', 'KEYCODE_BACK')


def audio_fallback():
    """When Dune failed because of the emulator's audio sink, play Drive (no audio) to tell the two apart."""
    log = subprocess.run(['adb', 'logcat', '-d'], capture_output=True, text=True).stdout
    if 'AudioSink' not in log:
        return
    print('== AudioSink errors in the log, trying Drive (no audio)')
    to_tabs()
    if play('m3', 'Drive') is not None:
        ok = wait_report(lambda r: max_position(r, 'm3') >= 5 * SECOND, 30)
        print(f'== Drive without audio plays: {bool(ok)}')
        close_player('m3')


def crash_report(category='android.intent.category.LAUNCHER'):
    """A crash in native code (here a SIGSEGV) never reaches the Java handler; the next start shows it anyway.
    Needs root to send the signal: works on the google_apis phone image, the TV image is a production build."""
    step('crash report')
    root = subprocess.run(['adb', 'root'], capture_output=True, text=True, timeout=30).stdout.strip()
    subprocess.run(['adb', 'wait-for-device'], timeout=60)
    time.sleep(3)
    pid = sh('pidof', PKG).strip()
    sh('kill', '-11', pid)
    time.sleep(4)
    if sh('pidof', PKG).strip() == pid:
        print(f'   app not killed ({root}), skipped')
        return
    sh('monkey', '-p', PKG, '-c', category, '1')
    shown = wait_for('Die App ist abgestürzt', 20)
    if shown:
        shot('crash-report')
    check('native crash shows a report on the next start', shown, ' | '.join(texts()[:4]))
    check('report offers Weiter zur App', bool(find('Weiter zur App')))
    key('KEYCODE_BACK')
    check('back leaves the report for the app', wait_for('Weiterschauen', 30))
    sh('am', 'force-stop', PKG)
    sh('monkey', '-p', PKG, '-c', category, '1')
    check('normal start after the report', wait_for('Weiterschauen', 30))


if __name__ == '__main__':
    login_and_tabs()
    discover()
    swipe_cards()
    folder_sheets()
    home_rows()
    genre_filter()
    dune_ok = direct_play()
    to_tabs()
    transcode()
    fallback()
    mpv_player()
    up_next()
    to_tabs()
    arr_status()
    play_on_demand()
    downloads_tab()
    library_requests()
    settings()
    if not dune_ok:
        audio_fallback()
    crash_report()
    check('app alive at the end', alive())
    finish()
