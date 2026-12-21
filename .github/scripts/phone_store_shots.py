"""Store screenshots of the phone app in demo mode (made-up titles, no server), in the language of SHOT_LANG."""
import time
from drive import allow_notifications, find_scrolling, shot, tap, tap_text, to_tabs, tr, wait_for

tap_text(tr('Demo ansehen', 'Try the demo'))
time.sleep(5)
allow_notifications()
wait_for(tr('Weiterschauen', 'Continue watching'), 30)
time.sleep(3)
shot('phone-01-home')
tap_text(tr('Bibliothek', 'Library'), last=True)
time.sleep(4)
node = find_scrolling('Fuchsbau')
if node is not None:
    tap(node)
    wait_for(tr('Abspielen', 'Play'), 10)
    time.sleep(3)
    shot('phone-03-detail')
    to_tabs()
tap_text(tr('Serien', 'Shows'), last=True) if wait_for(tr('Serien', 'Shows'), 3) else None
time.sleep(4)
shot('phone-04-series')
