// src/settings/SettingsContext.jsx
import { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SETTINGS_KEY = '@ankijapan/settings';

// Default — 0 (Мэтан сладкий). Если такого стиля нет в текущих vvm,
// VoicevoxContext автоматически переключит на первый рабочий.
const defaultSettings = {
  voiceStyleId: 0,
};

function sanitize(raw) {
  // НЕ проверяем styleId через STYLE_TO_MODEL: эта карта заполняется
  // асинхронно (probe в voicevox/index.js), и на старте она пуста.
  // Реальная проверка «стиль существует в текущих vvm» — в VoicevoxContext,
  // где есть availableStyles (реально прогретые стили).
  const styleId =
    raw &&
    typeof raw.voiceStyleId === 'number' &&
    Number.isFinite(raw.voiceStyleId) &&
    raw.voiceStyleId >= 0
      ? raw.voiceStyleId
      : defaultSettings.voiceStyleId;
  return { voiceStyleId: styleId };
}

const SettingsContext = createContext({
  ...defaultSettings,
  setVoiceStyleId: () => {},
  ready: false,
});

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(defaultSettings);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY).then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          const cleaned = sanitize(parsed);
          setSettings(cleaned);
          // Перезаписываем только если реально невалидно (не число / < 0),
          // а не «стиль отсутствует в карте, которая ещё не заполнена».
          if (!parsed || parsed.voiceStyleId !== cleaned.voiceStyleId) {
            AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(cleaned));
          }
        } catch {}
      }
      setReady(true);
    });
  }, []);

  const setVoiceStyleId = async (styleId) => {
    if (typeof styleId !== 'number' || !Number.isFinite(styleId) || styleId < 0) {
      return;
    }
    const next = { ...settings, voiceStyleId: styleId };
    setSettings(next);
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  };

  return (
    <SettingsContext.Provider value={{ ...settings, setVoiceStyleId, ready }}>
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => useContext(SettingsContext);