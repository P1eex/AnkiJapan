// src/voicevox/useVoicevox.js
// Тонкая обёртка над VoicevoxProvider. Оставлена для обратной совместимости:
// все экраны вызывают useVoicevox() и получают данные из единого контекста.

import { useVoicevoxContext } from './VoicevoxContext';

export function useVoicevox() {
  return useVoicevoxContext();
}