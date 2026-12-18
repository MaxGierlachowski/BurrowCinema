import { View } from 'react-native'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable } from '@/lib/tv'
import { cn } from '@/lib/utils'

export type Option<T> = { value: T; label: string }

/** Row of choice chips; Focusable, so it also works with the TV remote. */
export function Choice<T extends string | number | boolean>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string
  hint?: string
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <View className="gap-2">
      <View>
        <Text className="text-sm font-medium">{label}</Text>
        {hint && <Text className="text-xs text-muted-foreground">{hint}</Text>}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const active = option.value === value
          return (
            <Focusable
              key={String(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => {
                if (active) return
                haptic.select()
                onChange(option.value)
              }}
              className={cn('h-11 justify-center rounded-lg border border-border px-3', active && 'border-primary bg-primary/15')}
            >
              <Text className={cn('text-sm font-medium', active ? 'text-primary' : 'text-muted-foreground')}>{option.label}</Text>
            </Focusable>
          )
        })}
      </View>
    </View>
  )
}
