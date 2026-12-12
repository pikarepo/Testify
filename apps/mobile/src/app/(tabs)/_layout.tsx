import { Ionicons } from '@expo/vector-icons';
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

const LIGHT = palette.light;

const HOME_OPTIONS = { title: 'Home', tabBarIcon: HomeIcon };
const PRACTICE_OPTIONS = { title: 'Practice', tabBarIcon: PracticeIcon };
const TEST_OPTIONS = { title: 'Test', tabBarIcon: TestIcon };
const PROGRESS_OPTIONS = { title: 'Progress', tabBarIcon: ProgressIcon };
const SETTINGS_OPTIONS = { title: 'Settings', tabBarIcon: SettingsIcon };

/** Bottom navigation. Android-correct: system nav bar inset respected, no headers. */
export default function TabsLayout() {
  // Static colors on purpose: reactive color-scheme hooks caused a render loop
  // on Android ("Maximum update depth exceeded"). The app uses light theme.
  // Options objects are module-scope / memoized so the navigator never sees a
  // new options identity on every render of this layout.
  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom;

  const screenOptions = useMemo(
    () => ({
      headerShown: false as const,
      tabBarActiveTintColor: LIGHT.primary,
      tabBarInactiveTintColor: LIGHT.mutedForeground,
      tabBarStyle: {
        backgroundColor: LIGHT.surface,
        borderTopColor: LIGHT.border,
        height: 56 + bottomInset,
        paddingTop: 6,
        paddingBottom: bottomInset + 6,
      },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' as const },
    }),
    [bottomInset],
  );

  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen name="index" options={HOME_OPTIONS} />
      <Tabs.Screen name="practice" options={PRACTICE_OPTIONS} />
      <Tabs.Screen name="test" options={TEST_OPTIONS} />
      <Tabs.Screen name="progress" options={PROGRESS_OPTIONS} />
      <Tabs.Screen name="settings" options={SETTINGS_OPTIONS} />
    </Tabs>
  );
}

export type { IconName };
