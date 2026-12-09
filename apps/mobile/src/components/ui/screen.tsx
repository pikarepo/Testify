import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ScrollView, type ScrollViewProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { cn } from '@/lib/cn';
import { IconButton } from './button';
import { AppText } from './text';

/** Root container: background colour plus the top safe-area inset. */
export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View className={cn('flex-1 bg-background', className)} style={{ paddingTop: insets.top }}>
      {children}
    </View>
  );
}

/** Large left-aligned title with optional trailing actions, like modern feed apps. */
export function ScreenHeader({
  title,
  subtitle,
  actions,
  onBack,
  className,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  onBack?: () => void;
  className?: string;
}) {
  const colors = useThemeColors();

  return (
    <View className={cn('flex-row items-start justify-between gap-3 px-4 pb-3 pt-2', className)}>
      {onBack ? (
        <IconButton
          accessibilityLabel="Go back"
          onPress={onBack}
          className="-ml-2 mt-1"
          icon={<Ionicons name="chevron-back" size={22} color={colors.foreground} />}
        />
      ) : null}
      <View className="flex-1">
        <AppText variant="display" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" className="mt-0.5" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {actions ? <View className="flex-row items-center gap-1 pt-1">{actions}</View> : null}
    </View>
  );
}

/** Scroll body with bottom padding that clears the tab bar. */
export function ScreenScroll({
  children,
  contentContainerClassName,
  ...props
}: ScrollViewProps & { children: ReactNode; contentContainerClassName?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
      contentContainerClassName={cn('gap-3 px-4', contentContainerClassName)}
      {...props}
    >
      {children}
    </ScrollView>
  );
}
