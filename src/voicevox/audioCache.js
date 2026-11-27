// src/voicevox/audioCache.js
import * as FileSystem from 'expo-file-system/legacy';
import { synthesizeToFile } from './index';

// Версия кэша. Меняй при любой правке голосов/движка,
// чтобы старые (неправильные) wav-файлы не проигрывались.
const CACHE_VERSION = 5;

const memoryCache = new Map();
let cacheDirEnsured = false;

function cacheKey(text, styleId) {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) | 0;
  }
  return `v${CACHE_VERSION}_${styleId}_${Math.abs(h).toString(36)}`;
}

function cachePath(key) {
  return FileSystem.documentDirectory + 'tts-cache/' + key + '.wav';
}

async function ensureCacheDir() {
  if (cacheDirEnsured) return;
  const dir = FileSystem.documentDirectory + 'tts-cache/';
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  cacheDirEnsured = true;
}

export async function getCachedAudio(text, styleId) {
  const key = cacheKey(text, styleId);

  if (memoryCache.has(key)) return memoryCache.get(key);

  await ensureCacheDir();
  const path = cachePath(key);
  const info = await FileSystem.getInfoAsync(path);
  if (info.exists && (info.size ?? 0) > 0) {
    memoryCache.set(key, path);
    return path;
  }

  const generatedPath = await synthesizeToFile(text, styleId);

  // Копируем, а не перемещаем: moveAsync может упасть, если файл
  // уже существует или права не позволяют, и тогда кэш не работает.
  try {
    await FileSystem.copyAsync({ from: generatedPath, to: path });
    const check = await FileSystem.getInfoAsync(path);
    if (check.exists && (check.size ?? 0) > 0) {
      memoryCache.set(key, path);
      // Исходник в tts/ больше не нужен — удаляем, чтобы не засорять
      FileSystem.deleteAsync(generatedPath, { idempotent: true }).catch(() => {});
      return path;
    }
  } catch (e) {
    console.warn('[audioCache] copy failed:', String(e?.message || e));
  }

  // Резерв: если копирование не удалось — играем исходник и запоминаем в памяти
  memoryCache.set(key, generatedPath);
  return generatedPath;
}

export async function prefetchAudios(items) {
  for (const item of items) {
    try {
      await getCachedAudio(item.text, item.styleId);
    } catch {}
  }
}

export async function clearAudioCache() {
  memoryCache.clear();
  const dir = FileSystem.documentDirectory + 'tts-cache/';
  try {
    await FileSystem.deleteAsync(dir, { idempotent: true });
    cacheDirEnsured = false;
  } catch {}
}