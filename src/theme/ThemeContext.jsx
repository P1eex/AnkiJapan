// src/theme/ThemeContext.jsx
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'react-native';
import { recordEvent } from '../stats';

const THEME_MODE_KEY = '@ankijapan/theme_mode';
const THEME_CYCLE = ['system', 'light', 'dark'];

const ThemeModeContext = createContext({
  mode: 'system',
  isDark: false,
  setMode: () => {},
  cycle: () => {},
});

export function ThemeModeProvider({ children }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_MODE_KEY).then((v) => {
      if (v && THEME_CYCLE.includes(v)) setModeState(v);
      setReady(true);
    });
  }, []);

  const setMode = useCallback((newMode) => {
    if (!THEME_CYCLE.includes(newMode)) return;
    setModeState(newMode);
    AsyncStorage.setItem(THEME_MODE_KEY, newMode);
  }, []);

  const cycle = useCallback(() => {
    setModeState((prev) => {
      const next = THEME_CYCLE[(THEME_CYCLE.indexOf(prev) + 1) % THEME_CYCLE.length];
      AsyncStorage.setItem(THEME_MODE_KEY, next);
      return next;
    });
    recordEvent('theme_switch');
  }, []);

  const isDark = mode === 'system' ? systemScheme === 'dark' : mode === 'dark';

  return (
    <ThemeModeContext.Provider value={{ mode, isDark, setMode, cycle, ready }}>
      {children}
    </ThemeModeContext.Provider>
  );
}

export const useThemeMode = () => useContext(ThemeModeContext);