import { LibraryGrid } from '@/components/media/LibraryGrid'
import { Screen } from '@/components/Screen'

/** Apple TV tab: all movies. */
export default function MoviesTab() {
  return (
    <Screen>
      <LibraryGrid title="Filme" type="Movie" />
    </Screen>
  )
}
