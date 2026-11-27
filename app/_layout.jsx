// app/_layout.jsx
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { NavigationBar } from 'expo-navigation-bar';
import { PaperProvider, MD3LightTheme, MD3DarkTheme } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ThemeModeProvider, useThemeMode } from '../src/theme/ThemeContext';
import { SettingsProvider } from '../src/settings/SettingsContext';
import { VoicevoxProvider } from '../src/voicevox/VoicevoxContext';
import { AchievementProvider } from '../src/achievements/AchievementContext';
import { recordEvent } from '../src/stats';
import { RustoreUpdateClient } from 'react-native-rustore-update';
import { RustoreReviewClient } from 'react-native-rustore-review';
// import MyTracker from 'react-native-mytracker';

const lightTheme = { ...MD3LightTheme, colors: { ...MD3LightTheme.colors, primary: '#6750A4' } };
const darkTheme = { ...MD3DarkTheme, colors: { ...MD3DarkTheme.colors, primary: '#D0BCFF' } };

function hideNavigationBar() {
  if (Platform.OS !== 'android') return;
  try { NavigationBar.setHidden(true); } catch {}
}

function RootWithTheme() {
  const { isDark } = useThemeMode();
  const theme = isDark ? darkTheme : lightTheme;

  useEffect(() => {
    hideNavigationBar();
    const t1 = setTimeout(hideNavigationBar, 500);
    const t2 = setTimeout(hideNavigationBar, 1500);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') hideNavigationBar();
    });
    return () => { clearTimeout(t1); clearTimeout(t2); sub.remove(); };
  }, []);

  useEffect(() => { 
    // try { MyTracker.initTracker('88322225837110963794'); } catch (e) { console.warn('mytracker', e); }
    recordEvent('app_start', { platform: Platform.OS });

    try {
      RustoreUpdate.RustoreUpdateClient.init();
    } catch (e) {
      console.warn('[rustore] update init:', String(e?.message || e));
    }

    try {
      RustoreReview.RustoreReviewClient.init();
    } catch (e) {
      console.warn('[rustore] review init:', String(e?.message || e));
    }
   }, []);

  // useEffect(() => {
  //   try {
  //     RustoreUpdateClient.init();
  //     RustoreReviewClient.init();
  //   } catch (e) {
  //     console.warn('[rustore] init failed:', String(e?.message || e));
  //   }
  // }, []);

  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        <VoicevoxProvider>
          <AchievementProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: theme.colors.background },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="lesson/[char]" />
              <Stack.Screen name="lesson-row/[row]" />
              <Stack.Screen name="practice/[char]" />
              <Stack.Screen name="quiz" />
              <Stack.Screen name="writing-quiz" />
              <Stack.Screen name="stats" />
              <Stack.Screen name="word/edit" />
              <Stack.Screen name="my-words" />
              <Stack.Screen name="deck/[id]" />
              <Stack.Screen name="deck-card/edit" />
              <Stack.Screen name="deck-quiz" />
              <Stack.Screen name="hidden-analytics" />
              <Stack.Screen name="achievements" />
              <Stack.Screen name="onboarding" />
              <Stack.Screen name="help" />
              <Stack.Screen name="review-session" />
            </Stack>
            <StatusBar style="auto" />
          </AchievementProvider>
        </VoicevoxProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
}

export default function RootLayout() {
  return (
    <ThemeModeProvider>
      <SettingsProvider>
        <RootWithTheme />
      </SettingsProvider>
    </ThemeModeProvider>
  );
}