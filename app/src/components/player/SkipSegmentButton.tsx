import { SkipForward } from 'lucide-react-native'
import { Button } from '@/components/ui/button'

/**
 * "Intro überspringen" and friends. On TV it takes the focus while the controls are hidden, so Select presses it.
 * `focus` turning true again (controls hidden) moves the focus back here; the hidden controls took it along.
 * The label is passed as plain text, so the button turns it dark when it fills cream on focus.
 */
export function SkipSegmentButton({ label, focus, onPress }: { label: string; focus: boolean; onPress: () => void }) {
  return (
    <Button variant="secondary" size="lg" icon={SkipForward} preferredFocus={focus} accessibilityLabel={label} onPress={onPress} className="bg-black/70">
      {label}
    </Button>
  )
}
