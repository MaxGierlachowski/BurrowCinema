import { LibraryGrid } from '@/components/media/LibraryGrid'
import { Screen } from '@/components/Screen'
import { t } from '@shared/i18n'

/** Apple TV tab: all movies. */
export default function MoviesTab() {
  return (
    <Screen>
      <LibraryGrid title={t('Filme')} type="Movie" />
    </Screen>
  )
}
