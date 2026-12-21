"""Store screenshots of the Android TV app in demo mode (made-up titles, no server)."""
import time
from drive import key, shot, wait_for
from drive_tv import focus_to, focused, shows, sidebar


def main():
    wait_for('Willkommen', 30)
    focus_to('Demo ansehen', 'DOWN', 10)
    key('KEYCODE_DPAD_CENTER', pause=8)
    key('KEYCODE_DPAD_RIGHT', pause=4)
    shot('tv-01-home')
    key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_DOWN', pause=3)
    shot('tv-02-home-rows')
    key('KEYCODE_DPAD_UP', 'KEYCODE_DPAD_UP', pause=1)
    key('KEYCODE_DPAD_CENTER', pause=6)
    shot('tv-03-detail')
    key('KEYCODE_BACK', pause=3)
    if sidebar('Filme'):
        key('KEYCODE_DPAD_RIGHT', pause=4)
        shot('tv-04-movies')
    if sidebar('Serien'):
        key('KEYCODE_DPAD_RIGHT', pause=2)
        key('KEYCODE_DPAD_CENTER', pause=6)
        shot('tv-05-series')
        for _ in range(6):
            key('KEYCODE_DPAD_DOWN', pause=1)
            if shows(focused(), 'Staffel'):
                break
        shot('tv-06-seasons')


main()
