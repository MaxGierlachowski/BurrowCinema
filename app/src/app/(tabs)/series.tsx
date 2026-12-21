import { LibraryGrid } from '@/components/media/LibraryGrid'
import { Screen } from '@/components/Screen'
import { t } from '@shared/i18n'

/** Apple TV tab: all series. */
export default function SeriesTab() {
  return (
    <Screen>
      <LibraryGrid title={t('Serien')} type="Series" />
    </Screen>
  )
}
