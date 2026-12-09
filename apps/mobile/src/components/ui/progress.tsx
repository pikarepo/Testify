import { View } from 'react-native';
import { cn } from '@/lib/cn';

export type ProgressTone = 'primary' | 'success' | 'warning' | 'destructive';

const FILL_CLASS: Record<ProgressTone, string> = {
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

/** Thin accuracy/score bar. Values are clamped to 0–100. */
export function ProgressBar({
  value,
  tone = 'primary',
  className,
}: {
  value: number;
  tone?: ProgressTone;
  className?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-surface-muted', className)}
    >
      <View
        className={cn('h-full rounded-full', FILL_CLASS[tone])}
        style={{ width: `${clamped}%` }}
      />
    </View>
  );
}

/** Picks a tone from a percentage so every screen colours scores the same way. */
export function toneForPercentage(value: number): ProgressTone {
  if (value >= 75) return 'success';
  if (value >= 50) return 'primary';
  if (value >= 30) return 'warning';
  return 'destructive';
}
