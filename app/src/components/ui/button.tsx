import { cva, type VariantProps } from 'class-variance-authority'
import type { LucideIcon } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { ActivityIndicator } from 'react-native'
import { colors } from '@shared/theme'
import { haptic } from '@/lib/haptics'
import { Focusable, isTV, type FocusableProps } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { Icon, type IconColor } from './icon'
import { Text } from './text'

// Focusable adds the press feedback on phones; on TV buttons are pills that turn cream while focused.
const buttonVariants = cva(cn('flex-row items-center justify-center gap-2', isTV ? 'rounded-full' : 'rounded-xl'), {
  variants: {
    variant: {
      default: 'bg-primary',
      secondary: 'bg-secondary',
      outline: 'border border-border bg-transparent',
      ghost: 'bg-transparent',
      destructive: 'bg-destructive/15',
    },
    size: {
      default: isTV ? 'h-11 px-5' : 'h-11 px-4',
      sm: 'h-9 px-3',
      lg: isTV ? 'h-12 px-6' : 'h-12 px-5',
      icon: 'size-11',
      'icon-sm': 'size-9',
      'icon-lg': 'size-14 rounded-full',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
})

const textColor: Record<string, IconColor> = {
  default: 'primaryForeground',
  secondary: 'secondaryForeground',
  outline: 'foreground',
  ghost: 'foreground',
  destructive: 'destructive',
}

type Props = Omit<FocusableProps, 'children'> &
  VariantProps<typeof buttonVariants> & {
    className?: string
    icon?: LucideIcon
    loading?: boolean
    /** Spinner instead of the icon, but the button stays pressable and focusable (e.g. waiting for a title). */
    busy?: boolean
    children?: ReactNode
    /** Light tap feedback, on by default. */
    haptics?: boolean
  }

export function Button({
  variant,
  size,
  className,
  icon,
  loading,
  busy,
  children,
  haptics = true,
  disabled,
  onPress,
  // Small sizes stay below 44dp, the slop makes up for it.
  hitSlop = size === 'sm' || size === 'icon-sm' ? 4 : undefined,
  ...props
}: Props) {
  const base = textColor[variant ?? 'default']
  return (
    <Focusable
      disabled={disabled || loading}
      onPress={(e) => {
        if (haptics) haptic.tap()
        onPress?.(e)
      }}
      hitSlop={hitSlop}
      focusStyle="lift"
      focusedClassName="bg-foreground"
      className={cn(buttonVariants({ variant, size }), (disabled || loading) && 'opacity-50', className)}
      {...props}
    >
      {({ focused }) => {
        const color: IconColor = focused ? 'background' : base
        return (
          <>
            {loading || busy ? (
              <ActivityIndicator size="small" color={colors[color]} />
            ) : (
              icon && <Icon as={icon} color={color} size={size === 'icon-lg' ? 26 : 18} />
            )}
            {typeof children === 'string' ? (
              <Text className="font-medium" style={{ color: colors[color] }}>
                {children}
              </Text>
            ) : (
              children
            )}
          </>
        )
      }}
    </Focusable>
  )
}
