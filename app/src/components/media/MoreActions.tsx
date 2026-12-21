import { SlidersHorizontal } from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { Button } from '@/components/ui/button'
import { t } from '@shared/i18n'

/** The rarer actions of a title page (folder, profile, files, trailer) behind "Optionen", so it leads with Abspielen. */
export function MoreActions({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        size="lg"
        variant="secondary"
        icon={SlidersHorizontal}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
      >
        {open ? t('Weniger') : t('Optionen')}
      </Button>
      {open && <View className="w-full flex-row flex-wrap gap-3">{children}</View>}
    </>
  )
}
