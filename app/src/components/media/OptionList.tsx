import { Check, ChevronDown } from 'lucide-react-native'
import { useState } from 'react'
import { View } from 'react-native'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

export type Option<T extends string | number = string> = { value: T; label: string; hint?: string }

function Title({ children }: { children?: string }) {
  if (!children) return null
  return <Text className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</Text>
}

function Row<T extends string | number>({
  option,
  active,
  multiple,
  onPress,
}: {
  option: Option<T>
  active: boolean
  multiple?: boolean
  onPress: () => void
}) {
  return (
    <Focusable
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: active }}
      onPress={() => {
        haptic.select()
        onPress()
      }}
      className="flex-row items-center gap-3 rounded-lg px-3 py-3 active:bg-accent"
    >
      <View
        className={cn(
          'size-5 items-center justify-center border border-input',
          multiple ? 'rounded-md' : 'rounded-full',
          active && 'border-primary bg-primary',
        )}
      >
        {active && <Icon as={Check} size={14} color="primaryForeground" />}
      </View>
      <Text className="flex-1 font-medium" numberOfLines={1}>
        {option.label}
      </Text>
      {option.hint && <Text className="text-xs text-muted-foreground">{option.hint}</Text>}
    </Focusable>
  )
}

/** Radio style list, same look as the web OptionList in RequestButton. Collapsed it shows only the chosen option. */
export function OptionList<T extends string | number>({
  title,
  options,
  value,
  onChange,
  collapsed = false,
}: {
  title?: string
  options: Option<T>[]
  value: T | undefined
  onChange: (value: T) => void
  collapsed?: boolean
}) {
  const [open, setOpen] = useState(!collapsed)
  const chosen = options.find((option) => option.value === value)
  if (!open && chosen) {
    return (
      <View className="gap-1">
        <Title>{title}</Title>
        <Focusable
          accessibilityRole="button"
          accessibilityHint={t('Zeigt alle Möglichkeiten')}
          onPress={() => setOpen(true)}
          className="flex-row items-center gap-3 rounded-lg border border-border px-3 py-3 active:bg-accent"
        >
          <Text className="flex-1 font-medium" numberOfLines={1}>
            {chosen.label}
          </Text>
          <Text className="text-xs text-muted-foreground">{t('Ändern')}</Text>
          <Icon as={ChevronDown} size={16} color="mutedForeground" />
        </Focusable>
      </View>
    )
  }
  return (
    <View className="gap-1">
      <Title>{title}</Title>
      {options.map((option) => (
        <Row
          key={option.value}
          option={option}
          active={value === option.value}
          onPress={() => {
            onChange(option.value)
            if (collapsed) setOpen(false)
          }}
        />
      ))}
    </View>
  )
}

/** The same list with check boxes, several can be chosen. */
export function CheckList<T extends string | number>({
  title,
  options,
  values,
  onToggle,
}: {
  title?: string
  options: Option<T>[]
  values: T[]
  onToggle: (value: T) => void
}) {
  return (
    <View className="gap-1">
      <Title>{title}</Title>
      {options.map((option) => (
        <Row key={option.value} option={option} multiple active={values.includes(option.value)} onPress={() => onToggle(option.value)} />
      ))}
    </View>
  )
}
