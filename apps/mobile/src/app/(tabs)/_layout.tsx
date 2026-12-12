import { Ionicons } from '@expo/vector-icons';
import { useTheme } from 'app-frontend';
import { Tabs } from 'expo-router';
import { useMemo } from 'react';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { palette } from '@/theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface TabIconProps {
  focused: boolean;
  color: ColorValue;
  size: number;
}

/**
 * Icons are declared once at module scope. Building them inside the layout
 * would create a new component type on every render, making the navigator
 * unmount and remount all five icons on each pass.
 */
function HomeIcon({ focused, color, size }: TabIconProps) {
  return <Ionicons name={focused ? 'home' : 'home-outline'} size={size} color={color} />;
}

function PracticeIcon({ focused, color, size }: TabIconProps) {
  return <Ionicons name={focused ? 'flash' : 'flash-outline'} size={size} color={color} />;
}

function TestIcon({ focused, color, size }: TabIconProps) {
  return <Ionicons name={focused ? 'shield' : 'shield-outline'} size={size} color={color} />;
}

function ProgressIcon({ focused, color, size }: TabIconProps) {
  return (
    <Ionicons name={focused ? 'stats-chart' : 'stats-chart-outline'} size={size} color={color} />
  );
}

function SettingsIcon({ focused, color, size }: TabIconProps) {
  return <Ionicons name={focused ? 'settings' : 'settings-outline'} size={size} color={color} />;
}

/** Bottom navigation. Android-correct: system nav bar inset respected, no headers. */
export default function TabsLayout() {
  // Read the resolved scheme from the app theme store (stable snapshot)
  // instead of nativewind's useColorScheme, which can trigger render loops
  // when combined with Appearance updates on some Android devices.
  const { resolved } = useTheme();
  const colors = palette[resolved === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom;

  const screenOptions = useMemo(
    () => ({
      headerShown: false as const,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.mutedForeground,
      tabBarStyle: {
        backgroundColor: colors.surface,
        borderTopColor: colors.border,
        height: 56 + bottomInset,
        paddingTop: 6,
        paddingBottom: bottomInset + 6,
      },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' as const },
    }),
    [bottomInset, colors.border, colors.mutedForeground, colors.primary, colors.surface],
  );

  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: HomeIcon }} />
      <Tabs.Screen name="practice" options={{ title: 'Practice', tabBarIcon: PracticeIcon }} />
      <Tabs.Screen name="test" options={{ title: 'Test', tabBarIcon: TestIcon }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress', tabBarIcon: ProgressIcon }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: SettingsIcon }} />
    </Tabs>
  );
}

export type { IconName };
