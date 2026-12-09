import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, View } from 'react-native';
import { cn } from '@/lib/cn';
import { AppText } from './text';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'bg-primary active:opacity-90',
  secondary: 'bg-surface-muted active:opacity-80',
  ghost: 'bg-transparent active:bg-surface-muted',
  destructive: 'bg-destructive active:opacity-90',
};

const LABEL_CLASS: Record<ButtonVariant, string> = {
  primary: 'text-primary-foreground',
  secondary: 'text-foreground',
  ghost: 'text-primary',
  destructive: 'text-white',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'h-10 px-4',
  md: 'h-12 px-5',
  lg: 'h-14 px-6',
};

const LABEL_SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base',
};

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
  className?: string;
}

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  fullWidth = false,
  disabled,
  className,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled) || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      android_ripple={{ color: 'rgba(255,255,255,0.16)', borderless: false }}
      className={cn(
        'flex-row items-center justify-center gap-2 rounded-xl',
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        fullWidth && 'w-full',
        isDisabled && 'opacity-50',
        className,
      )}
      {...props}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variant === 'primary' ? '#ffffff' : undefined} />
      ) : (
        icon
      )}
      <AppText
        className={cn('font-semibold', LABEL_CLASS[variant], LABEL_SIZE_CLASS[size])}
        numberOfLines={1}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

/** Compact icon-only action used in screen headers. */
export function IconButton({
  icon,
  accessibilityLabel,
  className,
  ...props
}: Omit<PressableProps, 'children' | 'style'> & { icon: ReactNode; className?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      className={cn(
        'h-11 w-11 items-center justify-center rounded-full active:bg-surface-muted',
        className,
      )}
      {...props}
    >
      <View>{icon}</View>
    </Pressable>
  );
}
