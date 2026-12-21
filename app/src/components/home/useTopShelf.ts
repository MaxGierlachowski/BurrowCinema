import { createURL } from 'expo-linking'
import { useEffect } from 'react'
import { useSession } from '@shared/hooks/useAuth'
import { thumbUrl, type BaseItem, type Session } from '@shared/jellyfin'
import { episodeCode, progressPercent } from '@/components/media/MediaCard'
import { isAppleTV } from '@/lib/tv'
import { TopShelf, type TopShelfItem } from '../../../modules/top-shelf'
import { useNextUp, useResume } from './HomeRows'
import { t } from '@shared/i18n'

const MAX_ITEMS = 10

function shelfItem(session: Session, item: BaseItem): TopShelfItem {
  const code = episodeCode(item)
  const percent = progressPercent(item)
  return {
    id: item.Id,
    title: item.Type === 'Episode' ? [item.SeriesName ?? item.Name, code].filter(Boolean).join(' · ') : item.Name,
    imageUrl: thumbUrl(session, item, 800),
    progress: percent === undefined ? undefined : percent / 100,
    displayUrl: createURL(`item/${item.Id}`),
    playUrl: createURL(`player/${item.Id}`),
  }
}

/**
 * Apple TV: Weiterschauen and Nächste Folgen on the home screen's Top Shelf (modules/top-shelf), from the same
 * queries as the home rows. Cleared when the tabs go away, i.e. on sign out.
 */
export function useTopShelf() {
  const session = useSession()
  const resume = useResume(isAppleTV)
  const nextUp = useNextUp(isAppleTV)

  useEffect(() => {
    if (!TopShelf || !resume.data || !nextUp.data) return
    const resumeIds = new Set(resume.data.map((item) => item.Id))
    const sections = [
      { title: t('Weiterschauen'), items: resume.data },
      { title: t('Nächste Folgen'), items: nextUp.data.filter((item) => !resumeIds.has(item.Id)) },
    ]
    TopShelf.setSections(
      sections
        .map(({ title, items }) => ({ title, items: items.slice(0, MAX_ITEMS).map((item) => shelfItem(session, item)) }))
        .filter((section) => section.items.length > 0),
    )
  }, [session, resume.data, nextUp.data])

  useEffect(() => () => TopShelf?.setSections([]), [])
}
