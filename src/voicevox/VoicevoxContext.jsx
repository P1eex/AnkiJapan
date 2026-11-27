// src/voicevox/VoicevoxContext.jsx
import {
  createContext, useContext, useEffect, useState, useCallback, useMemo, useRef,
} from 'react';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import {
  ensureVoicevoxReady, ensureModelLoaded, getAvailableStyles,
} from './index';
import { getCachedAudio } from './audioCache';
import { useSettings } from '../settings/SettingsContext';

const Ctx = createContext({
  engineStatus: 'loading',
  isLoading: true,
  isReady: false,
  isError: false,
  synthesizing: false,
  lastError: null,
  playing: false,
  availableStyles: [],
  speak: async () => false,
});

export function VoicevoxProvider({ children }) {
  const { voiceStyleId, setVoiceStyleId, ready: settingsReady } = useSettings();
  const player = useAudioPlayer(null);
  const audioStatus = useAudioPlayerStatus(player);
  const [engineStatus, setEngineStatus] = useState('loading');
  const [synthesizing, setSynthesizing] = useState(false);
  const [lastError, setLastError] = useState(null);
  const [availableStyles, setAvailableStyles] = useState([]);

  const engineStatusRef = useRef(engineStatus);
  engineStatusRef.current = engineStatus;

  const initStyleIdRef = useRef(null);

  useEffect(() => {
    if (!settingsReady) return;
    if (initStyleIdRef.current !== null) return;
    initStyleIdRef.current = voiceStyleId;

    let cancelled = false;
    ensureVoicevoxReady(voiceStyleId)
      .then(() => {
        if (cancelled) return;
        setEngineStatus('ready');
        const avail = getAvailableStyles();
        setAvailableStyles(avail);
      })
      .catch((e) => {
        if (cancelled) return;
        setEngineStatus('error');
        setLastError(String(e?.message || e));
        setAvailableStyles(getAvailableStyles());
      });
    return () => { cancelled = true; };
  }, [settingsReady, voiceStyleId]);

  // Если текущий voiceStyleId недоступен — переключаем на первый рабочий
  useEffect(() => {
    if (engineStatus !== 'ready') return;
    if (availableStyles.length === 0) return;
    if (availableStyles.includes(voiceStyleId)) return;
    // Текущий не работает → переключаем на первый доступный
    setVoiceStyleId(availableStyles[0]);
  }, [engineStatus, availableStyles, voiceStyleId, setVoiceStyleId]);

  // При смене голоса — прогрев нужного стиля (может добавить в availableStyles)
  useEffect(() => {
    if (engineStatus !== 'ready') return;
    let cancelled = false;
    ensureModelLoaded(voiceStyleId)
      .then((ok) => {
        if (cancelled) return;
        // Обновляем availableStyles — если прогрев удался, добавится новый
        const avail = getAvailableStyles();
        setAvailableStyles((prev) => {
          if (prev.length === avail.length && prev.every((v, i) => v === avail[i])) {
            return prev;
          }
          return avail;
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [voiceStyleId, engineStatus]);

  const speak = useCallback(
    async (text) => {
      if (engineStatusRef.current !== 'ready') return false;
      if (!text) return false;
      setLastError(null);
      try {
        setSynthesizing(true);
        const uri = await getCachedAudio(text, voiceStyleId);
        try { player.pause(); } catch {}
        player.replace({ uri });
        try { player.seekTo(0); } catch {}
        player.play();
        return true;
      } catch (e) {
        setLastError(String(e?.message || e));
        return false;
      } finally {
        setSynthesizing(false);
      }
    },
    [voiceStyleId, player]
  );

  const playing = audioStatus?.playing ?? false;

  const value = useMemo(
    () => ({
      engineStatus,
      isLoading: engineStatus === 'loading',
      isReady: engineStatus === 'ready',
      isError: engineStatus === 'error',
      synthesizing,
      lastError,
      playing,
      availableStyles,
      speak,
    }),
    [engineStatus, synthesizing, lastError, playing, availableStyles, speak]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVoicevoxContext() {
  return useContext(Ctx);
}