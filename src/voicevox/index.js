// src/voicevox/index.js
import * as FileSystem from 'expo-file-system/legacy';
import { Asset } from 'expo-asset';
import * as Voicevox from 'expo-voicevox';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DICT_DIR_NAME = 'open_jtalk_dic_utf_8-1.11';
const READY_KEY = '@ankijapan/voicevox_ready_v1';

const DICT_ASSETS = {
  'char.bin': require('../../assets/open_jtalk_dic_utf_8-1.11/char.bin'),
  'left-id.def': require('../../assets/open_jtalk_dic_utf_8-1.11/left-id.def'),
  'matrix.bin': require('../../assets/open_jtalk_dic_utf_8-1.11/matrix.bin'),
  'pos-id.def': require('../../assets/open_jtalk_dic_utf_8-1.11/pos-id.def'),
  'rewrite.def': require('../../assets/open_jtalk_dic_utf_8-1.11/rewrite.def'),
  'right-id.def': require('../../assets/open_jtalk_dic_utf_8-1.11/right-id.def'),
  'sys.dic': require('../../assets/open_jtalk_dic_utf_8-1.11/sys.dic'),
  'unk.dic': require('../../assets/open_jtalk_dic_utf_8-1.11/unk.dic'),
};

const vvmContext = require.context('../../assets/vvm', false, /\.vvm$/);
const VVM_ASSETS = {};
vvmContext.keys().forEach((key) => {
  const name = key.replace(/^\.\//, '').replace(/\.vvm$/, '');
  VVM_ASSETS[name] = vvmContext(key);
});

const KNOWN_STYLE_INFO = {
  0:  { character: 'Мэтан',    gender: 'женский', style: 'сладкий' },
  1:  { character: 'Зундамон', gender: 'женский', style: 'сладкий' },
  2:  { character: 'Мэтан',    gender: 'женский', style: 'обычный' },
  3:  { character: 'Зундамон', gender: 'женский', style: 'обычный' },
  4:  { character: 'Мэтан',    gender: 'женский', style: 'сексуальный' },
  5:  { character: 'Зундамон', gender: 'женский', style: 'сексуальный' },
  6:  { character: 'Мэтан',    gender: 'женский', style: 'цундэрэ' },
  7:  { character: 'Зундамон', gender: 'женский', style: 'цундэрэ' },
  8:  { character: 'Цумуги',   gender: 'женский', style: 'обычный' },
  9:  { character: 'Рицу',     gender: 'женский', style: 'обычный' },
  10: { character: 'Хау',      gender: 'женский', style: 'обычный' },
  11: { character: 'Такэхиро', gender: 'мужской', style: 'обычный' },
  12: { character: 'Котаро',   gender: 'мужской', style: 'обычный' },
  13: { character: 'Рюсэй',    gender: 'мужской', style: 'обычный' },
  14: { character: 'Химари',   gender: 'женский', style: 'обычный' },
  15: { character: 'Сора',     gender: 'женский', style: 'сладкий' },
  16: { character: 'Сора',     gender: 'женский', style: 'обычный' },
  17: { character: 'Сора',     gender: 'женский', style: 'сексуальный' },
  18: { character: 'Сора',     gender: 'женский', style: 'цундэрэ' },
  19: { character: 'Сора',     gender: 'женский', style: 'шёпот' },
  20: { character: 'Мотико',   gender: 'женский', style: 'обычный' },
  21: { character: 'Кензаки',  gender: 'мужской', style: 'обычный' },
  22: { character: 'Кензаки',  gender: 'мужской', style: 'шёпот' },
  23: { character: 'WhiteCUL', gender: 'женский', style: 'обычный' },
  24: { character: 'WhiteCUL', gender: 'женский', style: 'весёлый' },
};

export const STYLE_TO_MODEL = {};
export const VOICE_INFO = {};

const STYLEMAP_CACHE_FILE = 'voicevox-stylemap-v1.json';
let styleMapPromise = null;

async function detectStyleMap() {
  if (styleMapPromise) return styleMapPromise;
  styleMapPromise = (async () => {
    const cachePath = FileSystem.documentDirectory + STYLEMAP_CACHE_FILE;

    try {
      const info = await FileSystem.getInfoAsync(cachePath);
      if (info.exists) {
        const text = await FileSystem.readAsStringAsync(cachePath);
        const parsed = JSON.parse(text);
        let valid = true;
        for (const [, fileName] of Object.entries(parsed)) {
          if (!VVM_ASSETS[fileName]) { valid = false; break; }
        }
        if (valid) {
          console.log('[voicevox] styleMap из кэша:', parsed);
          return parsed;
        }
        console.log('[voicevox] кэш styleMap невалиден — пересчитываю');
      }
    } catch (e) {
      console.warn('[voicevox] не удалось прочитать кэш styleMap:', String(e?.message || e));
    }

    console.log('[voicevox] probe: определяю стили в vvm-файлах...');
    const map = {};
    const candidateIds = Object.keys(KNOWN_STYLE_INFO).map(Number);
    const fileNames = Object.keys(VVM_ASSETS).sort(
      (a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0)
    );

    for (const fileName of fileNames) {
      const loaded = await loadModelOnce(fileName);
      if (!loaded) {
        console.warn('[voicevox] probe: не удалось загрузить', fileName + '.vvm');
        continue;
      }
      for (const styleId of candidateIds) {
        if (map[styleId]) continue;
        const ok = await tryWarmupTts(styleId);
        if (ok) {
          map[styleId] = fileName;
          console.log(`[voicevox] probe: стиль ${styleId} → ${fileName}.vvm`);
        }
      }
    }

    try {
      await FileSystem.writeAsStringAsync(cachePath, JSON.stringify(map));
    } catch (e) {
      console.warn('[voicevox] не удалось сохранить кэш styleMap:', String(e?.message || e));
    }

    return map;
  })();
  return styleMapPromise;
}

function applyStyleMap(map) {
  for (const k of Object.keys(STYLE_TO_MODEL)) delete STYLE_TO_MODEL[k];
  for (const k of Object.keys(VOICE_INFO)) delete VOICE_INFO[k];
  for (const [sid, fileName] of Object.entries(map)) {
    const styleId = Number(sid);
    STYLE_TO_MODEL[styleId] = fileName;
    VOICE_INFO[styleId] = KNOWN_STYLE_INFO[styleId] || {
      character: `Голос ${styleId}`,
      gender: '—',
      style: '—',
    };
  }
}

const verifiedStyles = new Set();
let setupPromise = null;
let initialized = false;
let ttsQueue = Promise.resolve();

// ---- НОВОЕ: проверка, что всё уже готово и можно пропустить прогрев ----
async function isSetupCached() {
  try {
    const flag = await AsyncStorage.getItem(READY_KEY);
    if (flag !== 'true') return false;

    const docDir = FileSystem.documentDirectory;
    // Проверяем словарь (хотя бы один файл)
    const dictInfo = await FileSystem.getInfoAsync(docDir + DICT_DIR_NAME + '/sys.dic');
    if (!dictInfo.exists) return false;

    // Проверяем все .vvm
    for (const name of Object.keys(VVM_ASSETS)) {
      const info = await FileSystem.getInfoAsync(docDir + 'vvm/' + name + '.vvm');
      if (!info.exists) return false;
    }

    return true;
  } catch {
    return false;
  }
}

async function markSetupCached() {
  try { await AsyncStorage.setItem(READY_KEY, 'true'); } catch {}
}

export function ensureVoicevoxReady(preferredStyleId) {
  if (!setupPromise) {
    setupPromise = doSetup(preferredStyleId).catch((e) => {
      setupPromise = null;
      throw e;
    });
  }
  return setupPromise;
}

export function getAvailableStyles() {
  return Array.from(verifiedStyles).sort((a, b) => a - b);
}

async function doSetup(preferredStyleId) {
  const docDir = FileSystem.documentDirectory;
  const dictTargetDir = docDir + DICT_DIR_NAME + '/';

  // 1. Копируем словарь (только если его нет)
  const dictInfo = await FileSystem.getInfoAsync(dictTargetDir);
  if (!dictInfo.exists) {
    await FileSystem.makeDirectoryAsync(dictTargetDir, { intermediates: true });
    for (const [filename, moduleId] of Object.entries(DICT_ASSETS)) {
      const [asset] = await Asset.loadAsync(moduleId);
      await FileSystem.copyAsync({
        from: asset.localUri,
        to: dictTargetDir + filename,
      });
    }
  }

  // 2. Копируем vvm (только если их нет)
  await FileSystem.makeDirectoryAsync(docDir + 'vvm/', { intermediates: true });
  for (const [name, moduleId] of Object.entries(VVM_ASSETS)) {
    const targetPath = docDir + 'vvm/' + name + '.vvm';
    const info = await FileSystem.getInfoAsync(targetPath);
    if (!info.exists) {
      try {
        const [asset] = await Asset.loadAsync(moduleId);
        await FileSystem.copyAsync({ from: asset.localUri, to: targetPath });
      } catch (e) {
        console.warn('[voicevox] не удалось скопировать vvm', name, String(e?.message || e));
      }
    }
  }

  // 3. Инициализация движка (нужна при каждом старте процесса, но она быстрая)
  if (!initialized) {
    const dictPath = (docDir + DICT_DIR_NAME).replace('file://', '');
    await Voicevox.initialize({
      openJtalkDictDir: dictPath,
      cpuNumThreads: 4,
    });
    initialized = true;
  }

  // 4. Проверяем, можно ли пропустить probe и прогрев
  const cached = await isSetupCached();

  if (cached) {
    // Загружаем карту стилей из кэша (быстро, файл уже есть)
    const map = await detectStyleMap(); // вернёт из кэша
    applyStyleMap(map);

    // Восстанавливаем verifiedStyles без warmup
    for (const sid of Object.keys(map).map(Number)) {
      verifiedStyles.add(sid);
    }
    console.log('[voicevox] быстрый старт: стили уже проверены', getAvailableStyles());
    return;
  }

  // ---- Первый запуск (или файлы пропали): полный probe + прогрев ----
  const map = await detectStyleMap();
  applyStyleMap(map);

  const order = [];
  if (Number.isFinite(preferredStyleId) && map[preferredStyleId]) {
    order.push(preferredStyleId);
  }
  const sortedIds = Object.keys(map).map(Number).sort((a, b) => a - b);
  for (const sid of sortedIds) {
    if (!order.includes(sid)) order.push(sid);
  }

  let warmedCount = 0;
  for (const styleId of order) {
    const ok = await warmupOne(styleId);
    if (ok) {
      warmedCount++;
      console.log('[voicevox] прогрет стиль', styleId);
    } else {
      console.warn('[voicevox] стиль не прошёл прогрев:', styleId);
    }
  }

  if (warmedCount > 0) {
    await markSetupCached(); // ← сохраняем флаг, что всё готово
    console.log('[voicevox] готово стилей:', getAvailableStyles());
  } else {
    console.warn('[voicevox] Не удалось прогреть ни один стиль VOICEVOX');
  }
}

async function warmupOne(styleId) {
  const modelName = STYLE_TO_MODEL[styleId];
  if (!modelName) return false;
  const loaded = await loadModelOnce(modelName);
  if (!loaded) return false;
  const ok = await tryWarmupTts(styleId);
  if (ok) verifiedStyles.add(styleId);
  return ok;
}

async function loadModelOnce(modelName) {
  const vvmPath = (FileSystem.documentDirectory + 'vvm/' + modelName + '.vvm')
    .replace('file://', '');
  try {
    await Voicevox.loadModel(vvmPath);
    return true;
  } catch (e) {
    const msg = String(e?.message || e);
    const already =
      msg.includes('同じIDのモデル') ||
      msg.includes('same ID') ||
      msg.includes('already');
    if (already) return true;
    console.warn('[voicevox] loadModel error for', modelName, ':', msg);
    return false;
  }
}

async function tryWarmupTts(styleId) {
  const tmp = FileSystem.cacheDirectory + `__warm_${styleId}.wav`;
  const nativeTmp = tmp.replace('file://', '');
  try {
    await Voicevox.tts('あ', styleId, nativeTmp);
    return true;
  } catch {
    return false;
  } finally {
    FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
  }
}

async function loadModelForStyle(styleId) {
  const modelName = STYLE_TO_MODEL[styleId];
  if (!modelName) return false;
  const loaded = await loadModelOnce(modelName);
  if (!loaded) return false;
  if (verifiedStyles.has(styleId)) return true;
  const ok = await tryWarmupTts(styleId);
  if (ok) verifiedStyles.add(styleId);
  return ok;
}

export async function ensureModelLoaded(styleId) {
  await ensureVoicevoxReady();
  return loadModelForStyle(styleId);
}

async function doSynthesize(text, styleId) {
  await ensureVoicevoxReady();

  const ok = await loadModelForStyle(styleId);
  if (!ok) {
    const fallback = getAvailableStyles()[0];
    if (fallback === undefined) throw new Error('Нет доступных стилей VOICEVOX');
    if (!(await loadModelForStyle(fallback))) {
      throw new Error('Не удалось загрузить ни один стиль VOICEVOX');
    }
    styleId = fallback;
  }

  const ttsDir = FileSystem.documentDirectory + 'tts/';
  const info = await FileSystem.getInfoAsync(ttsDir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(ttsDir, { intermediates: true });
  }
  const unique = Math.random().toString(36).slice(2, 8);
  const outputPath = ttsDir + `voice_${styleId}_${Date.now()}_${unique}.wav`;
  const nativePath = outputPath.replace('file://', '');

  await Voicevox.tts(text, styleId, nativePath);
  return outputPath;
}

export async function synthesizeToFile(text, styleId) {
  const job = ttsQueue.then(() => doSynthesize(text, styleId));
  ttsQueue = job.catch(() => {});
  return job;
}