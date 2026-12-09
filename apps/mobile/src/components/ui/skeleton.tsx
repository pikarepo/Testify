import { View } from 'react-native';
import { cn } from '@/lib/cn';

/** Static placeholder block used while a screen's first load resolves. */
export function Skeleton({ className }: { className?: string }) {
  return <View className={cn('rounded-xl bg-surface-muted', className)} />;
}

/** A short stack of skeleton rows for list-shaped content. */
export function SkeletonList({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <View className={cn('gap-2', className)}>
      {/* Placeholder rows have no identity; a fixed index key is correct here. */}
      {Array.from({ length: rows }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder list
        <Skeleton key={index} className="h-16" />
      ))}
    </View>
  );
}
