// src/dict/searchHistory.js
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@ankijapan/dict_search_history';
const MAX = 10;

let cached = null;
let loadingPromise = null;
let mutationQueue = Promise.resolve();

async function load() {
  if (cached) return cached;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      cached = Array.isArray(parsed)
        ? parsed.filter(x => typeof x === 'string' && x.trim()).slice(0, MAX)
        : [];
    } catch {
      cached = [];
    }
    return cached;
  })();
  return loadingPromise;
}

export async function getSearchHistory() {
  return await load();
}

export function addToSearchHistory(query) {
  const q = String(query || '').trim();
  if (!q) return Promise.resolve();
  mutationQueue = mutationQueue.then(async () => {
    const list = await load();
    // Если первый элемент — префикс нового запроса, значит пользователь
    // всё ещё печатал тот же самый запрос. Заменяем, а не накапливаем.
    let filtered = list;
    if (filtered.length > 0 && q.startsWith(filtered[0]) && q !== filtered[0]) {
      filtered = filtered.slice(1);
    }
    const next = [q, ...filtered.filter(x => x !== q)].slice(0, MAX);
    cached = next;
    try { await AsyncStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  }).catch(() => {});
  return mutationQueue;
}

export function clearSearchHistory() {
  mutationQueue = mutationQueue.then(async () => {
    cached = [];
    try { await AsyncStorage.removeItem(KEY); } catch {}
  }).catch(() => {});
  return mutationQueue;
}