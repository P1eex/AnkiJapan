// src/utils/pitch.js
import { PITCH_PATTERN } from '../data/pitchAccents';

// Возвращает визуальную строку паттерна, например "H-L-L" или "H-L".
// Если паттерн неизвестен — возвращает null.
export function getPitchDisplay(word) {
  const pattern = PITCH_PATTERN[word];
  if (!pattern) return null;
  return pattern.split('').join('-');
}