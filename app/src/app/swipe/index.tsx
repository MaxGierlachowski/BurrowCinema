import { PhoneSwipe } from '@/components/swipe/PhoneSwipe'
import { TvSwipe } from '@/components/swipe/TvSwipe'
import { isTV } from '@/lib/tv'

/** Swipen: one new film or series after the other, opened from Entdecken. */
export default isTV ? TvSwipe : PhoneSwipe
