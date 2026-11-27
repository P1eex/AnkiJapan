// app/(tabs)/_layout.jsx
import { useEffect } from 'react';
import { Appbar, useTheme } from 'react-native-paper';
import { Tabs, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useThemeMode } from '../../src/theme/ThemeContext';

const ONBOARDING_KEY = '@ankijapan/onboarding_seen';

const THEME_ICON = {
  system: 'theme-light-dark',
  light: 'white-balance-sunny',
  dark: 'weather-night',
};

const ROUTE_TITLES = {
  index: 'Азбука',
  dictionary: 'Словарь',
  decks: 'Колоды',
  review: 'Повторение',
  settings: 'Настройки',
};

export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { mode, cycle } = useThemeMode();
  const router = useRouter();

  // Автозапуск общего онбординга при первом заходе
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const seen = await AsyncStorage.getItem(ONBOARDING_KEY);
        if (!seen && !cancelled) {
          router.push('/onboarding');
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [router]);

  const extraTop = 8;
  const extraBottom = 16;

  return (
    <Tabs
      screenOptions={({ route }) => ({
        header: () => {
          const subtitle = ROUTE_TITLES[route.name] || '';
          return (
            <Appbar.Header>
              <Appbar.Content title="AnkiJapan" subtitle={subtitle} />
              <Appbar.Action
                icon="help-circle-outline"
                onPress={() => router.push(`/help?tab=${encodeURIComponent(route.name)}`)}
                accessibilityLabel="Подсказка по экрану"
              />
              <Appbar.Action icon={THEME_ICON[mode]} onPress={cycle} />
            </Appbar.Header>
          );
        },
        sceneStyle: { backgroundColor: theme.colors.background },
        tabBarStyle: {
          backgroundColor: theme.colors.elevation?.level2 || theme.colors.surface,
          borderTopColor: theme.colors.outlineVariant,
          height: 60 + extraTop + extraBottom + (insets.bottom || 0),
          paddingTop: extraTop,
          paddingBottom: extraBottom + (insets.bottom || 0),
        },
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
      })}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Азбука',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="grid" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="dictionary"
        options={{
          title: 'Словарь',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="book-search" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="decks"
        options={{
          title: 'Колоды',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="cards" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="review"
        options={{
          title: 'Повторение',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="repeat" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Настройки',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="cog" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}