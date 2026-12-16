import { LibraryGrid } from '@/components/media/LibraryGrid'
import { Screen } from '@/components/Screen'

/** Apple TV tab: all series. */
export default function SeriesTab() {
  return (
    <Screen>
      <LibraryGrid title="Serien" type="Series" />
    </Screen>
  )
}
