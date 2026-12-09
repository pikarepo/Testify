import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '@/lib/cn';
import { AppText } from './text';

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <View className={cn('items-center justify-center px-6 py-10', className)}>
      {icon ? (
        <View className="mb-3 h-12 w-12 items-center justify-center rounded-full bg-surface-muted">
          {icon}
        </View>
      ) : null}
      <AppText variant="heading" className="text-center">
        {title}
      </AppText>
      {description ? (
        <AppText variant="caption" className="mt-1 text-center leading-5">
          {description}
        </AppText>
      ) : null}
      {action ? <View className="mt-4">{action}</View> : null}
    </View>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  action,
  className,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <View className={cn('items-center justify-center px-6 py-10', className)}>
      <AppText variant="heading" className="text-center text-destructive">
        {title}
      </AppText>
      {description ? (
        <AppText variant="caption" className="mt-1 text-center leading-5">
          {description}
        </AppText>
      ) : null}
      {action ? <View className="mt-4">{action}</View> : null}
    </View>
  );
}
