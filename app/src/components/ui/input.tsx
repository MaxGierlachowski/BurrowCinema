import { useState, type ComponentRef, type Ref } from 'react'
import { TextInput, type TextInputProps } from 'react-native'
import { colors } from '@shared/theme'
import { isTV } from '@/lib/tv'
import { cn } from '@/lib/utils'

export type InputRef = ComponentRef<typeof TextInput>

/** Text field; on TV the remote focus shows as a cream border, like the focus ring elsewhere. */
export function Input({ className, onFocus, onBlur, ...props }: TextInputProps & { className?: string; ref?: Ref<InputRef> }) {
  const [focused, setFocused] = useState(false)
  return (
    <TextInput
      placeholderTextColor={colors.mutedForeground}
      selectionColor={colors.primary}
      cursorColor={colors.primary}
      onFocus={(e) => {
        setFocused(true)
        onFocus?.(e)
      }}
      onBlur={(e) => {
        setFocused(false)
        onBlur?.(e)
      }}
      className={cn(
        'h-12 rounded-xl border border-input bg-card px-4 font-sans text-base text-foreground',
        className,
        isTV && focused && 'border-2 border-foreground',
      )}
      {...props}
    />
  )
}
