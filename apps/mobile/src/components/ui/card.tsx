import { View, type ViewProps } from 'react-native';
import { cn } from '@/lib/cn';
import { AppText } from './text';

export interface CardProps extends ViewProps {
  className?: string;
}

/** Flat surface with a hairline border — the app's only container shape. */
export function Card({ className, ...props }: CardProps) {
  return (
    <View
      className={cn('overflow-hidden rounded-2xl border border-border bg-surface', className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <View className={cn('flex-row items-start justify-between gap-3 px-4 pt-4', className)}>
      <View className="flex-1">
        <AppText variant="heading">{title}</AppText>
        {description ? (
          <AppText variant="caption" className="mt-0.5">
            {description}
          </AppText>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function CardBody({ className, ...props }: CardProps) {
  return <View className={cn('p-4', className)} {...props} />;
}

export function Divider({ className }: { className?: string }) {
  return <View className={cn('h-px bg-border', className)} />;
}
