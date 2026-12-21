"""Store screenshots of the phone app in demo mode (made-up titles, no server)."""
import time
from drive import allow_notifications, find_scrolling, scroll_top, shot, tap, tap_text, to_tabs, wait_for

tap_text('Demo ansehen')
time.sleep(5)
allow_notifications()
wait_for('Weiterschauen', 30)
time.sleep(3)
shot('phone-01-home')
tap_text('Bibliothek', last=True)
time.sleep(4)
shot('phone-02-library')
node = find_scrolling('Fuchsbau')
if node is not None:
    tap(node)
    wait_for('Abspielen', 10)
    time.sleep(3)
    shot('phone-03-detail')
    to_tabs()
tap_text('Serien', last=True) if wait_for('Serien', 3) else None
time.sleep(4)
shot('phone-04-series')
