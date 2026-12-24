import { Clapperboard } from 'lucide-react-native'
import { Linking, Platform } from 'react-native'
import { toast } from 'sonner-native'
import type { Kind } from '@shared/discover/types'
import { useTrailer } from '@shared/hooks/useTrailer'
import { t } from '@shared/i18n'
import { youtubeId } from '@shared/trailer'
import { Button } from '@/components/ui/button'
import { isTV, useFocusOnReturn } from '@/lib/tv'

/** Address that opens the YouTube app itself. The iPhone already does that for the normal link. */
function appUrl(url: string) {
  const id = youtubeId(url)
  if (!id) return url
  if (Platform.OS === 'android') return `vnd.youtube:${id}`
  return isTV ? `youtube://www.youtube.com/watch?v=${id}` : url
}

/** Opens the trailer in the YouTube app, else in the browser. */
const openTrailer = (url: string) =>
  Linking.openURL(appUrl(url))
    .catch(() => Linking.openURL(url))
    .catch(() => toast.error(t('Die YouTube App ist nicht installiert')))

type Props = { kind: Kind; tmdbId?: string | number; url?: string }

/** Trailer of a title page; nothing when there is none. */
export function TrailerButton({ kind, tmdbId, url }: Props) {
  const trailer = useTrailer(kind, tmdbId, url)
  const { returned, leave } = useFocusOnReturn()
  if (!trailer) return null
  const open = () => {
    leave()
    void openTrailer(trailer)
  }
  return (
    <Button size="lg" variant="secondary" icon={Clapperboard} preferredFocus={returned} onPress={open}>
      Trailer
    </Button>
  )
}
