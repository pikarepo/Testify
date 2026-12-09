import { Pressable } from 'react-native';
import { cn } from '@/lib/cn';
import { AppText } from './text';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  className?: string;
}

/** Selectable pill used for filters and topic pickers. */
export function Chip({ label, selected = false, onPress, className }: ChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={cn(
        'min-h-11 justify-center rounded-full border px-4 active:opacity-80',
        selected ? 'border-primary bg-primary-soft' : 'border-border bg-surface',
        className,
      )}
    >
      <AppText
        className={cn('text-xs font-semibold', selected ? 'text-primary' : 'text-muted-foreground')}
        numberOfLines={1}
      >
        {label}
      </AppText>
    </Pressable>
  );
}
