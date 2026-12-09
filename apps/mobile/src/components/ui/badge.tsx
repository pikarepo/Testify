import { View } from 'react-native';
import { cn } from '@/lib/cn';
import { AppText } from './text';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'destructive';

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: 'bg-surface-muted',
  primary: 'bg-primary-soft',
  success: 'bg-success-soft',
  warning: 'bg-warning-soft',
  destructive: 'bg-destructive-soft',
};

const TEXT_CLASS: Record<BadgeTone, string> = {
  neutral: 'text-muted-foreground',
  primary: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
  destructive: 'text-destructive',
};

export function Badge({
  label,
  tone = 'neutral',
  className,
}: {
  label: string;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <View className={cn('rounded-full px-2.5 py-1', TONE_CLASS[tone], className)}>
      <AppText className={cn('text-2xs font-semibold', TEXT_CLASS[tone])} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}
