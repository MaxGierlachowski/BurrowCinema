"""Store screenshots of the Android TV app in demo mode (made-up titles, no server), in the language of SHOT_LANG."""
from drive import key, shot, tr, wait_for
from drive_tv import focus_to, focused, shows, sidebar


def main():
    wait_for(tr('Willkommen', 'Welcome'), 30)
    focus_to(tr('Demo ansehen', 'try the demo'), 'DOWN', 10)
    key('KEYCODE_DPAD_CENTER', pause=8)
    key('KEYCODE_DPAD_RIGHT', pause=4)
    shot('tv-01-home')
    key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', pause=3)
    shot('tv-02-home-rows')
    key('KEYCODE_DPAD_UP', 'KEYCODE_DPAD_UP', pause=1)
    if sidebar(tr('Filme', 'Movies')):
        key('KEYCODE_DPAD_RIGHT', pause=4)
        shot('tv-04-movies')
    if sidebar(tr('Serien', 'Shows')):
        key('KEYCODE_DPAD_RIGHT', pause=2)
        key('KEYCODE_DPAD_CENTER', pause=6)
        shot('tv-05-series')
        for _ in range(6):
            key('KEYCODE_DPAD_DOWN', pause=1)
            if shows(focused(), tr('Staffel', 'Season')):
                break
        shot('tv-06-seasons')


main()
