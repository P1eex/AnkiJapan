// src/dict/index.js
import * as FileSystem from 'expo-file-system/legacy';
import { Asset } from 'expo-asset';
import * as SQLite from 'expo-sqlite';
import { searchUserWords } from '../userDict';
import { detectScript, romajiToKana, cyrillicToKana } from '../utils/transliterate';

const DICT_DB_NAME = 'dict.sqlite';
const MIN_SIZE = 10 * 1024 * 1024;

let dbPromise = null;
let ftsAvailable = null;
let sizeCache = null;
let indexesEnsured = false;

export function getDictDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const sqliteDir = FileSystem.documentDirectory + 'SQLite/';
      const targetPath = sqliteDir + DICT_DB_NAME;

      await FileSystem.makeDirectoryAsync(sqliteDir, { intermediates: true }).catch(() => {});

      const info = await FileSystem.getInfoAsync(targetPath);
      const needsCopy = !info.exists || (info.size ?? 0) < MIN_SIZE;

      if (needsCopy) {
        const asset = Asset.fromModule(require('../../assets/dict.sqlite'));
        await asset.downloadAsync();
        if (!asset.localUri) throw new Error('[dict] asset.localUri is null');
        if (info.exists) await FileSystem.deleteAsync(targetPath, { idempotent: true });
        await FileSystem.copyAsync({ from: asset.localUri, to: targetPath });
        indexesEnsured = false;
        sizeCache = null;
      }

      const db = await SQLite.openDatabaseAsync(DICT_DB_NAME);
      ftsAvailable = await checkFtsAvailable(db);
      await ensureIndexes(db);
      return db;
    })();
  }
  return dbPromise;
}

async function ensureIndexes(db) {
  if (indexesEnsured) return;
  try {
    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_dict_first_kana ON dict_entries(first_kana);
      CREATE INDEX IF NOT EXISTS idx_dict_kana ON dict_entries(kana);
    `);
  } catch {}
  indexesEnsured = true;
}

async function checkFtsAvailable(db) {
  try {
    await db.execAsync('CREATE VIRTUAL TABLE IF NOT EXISTS __fts_probe USING fts5(x)');
    await db.execAsync('DROP TABLE IF EXISTS __fts_probe');
    return true;
  } catch {
    return false;
  }
}

export async function isFtsAvailable() {
  if (ftsAvailable === null) await getDictDb();
  return ftsAvailable;
}

function splitVariants(str) {
  if (!str) return [];
  const seen = new Set();
  const out = [];
  for (const raw of String(str).split(',')) {
    const v = raw.trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

function normalizeRow(row) {
  return {
    ...row,
    kanji: splitVariants(row.kanji),
    kana: splitVariants(row.kana),
    source: 'builtin',
  };
}

// ------------------------------------------------------------------
// Релевантность: точное совпадение → префикс → вхождение → перевод.
// ------------------------------------------------------------------
function relevanceScore(row, qTarget) {
  const ql = qTarget.toLowerCase();
  const kana = (row.kana || []).map(s => s.toLowerCase());
  const kanji = (row.kanji || []).map(s => s.toLowerCase());

  if (kanji.some(v => v === ql)) return 0;
  if (kana.some(v => v === ql)) return 0;

  if (kanji.some(v => v.startsWith(ql))) return 1;
  if (kana.some(v => v.startsWith(ql))) return 1;

  if (kana.some(v => v.includes(ql))) return 2;
  if (kanji.some(v => v.includes(ql))) return 2;

  return 3; // только по переводу (gloss_ru) или не сработало
}

function sortByRelevance(rows, qTarget) {
  return rows
    .map((r, idx) => ({ r, s: relevanceScore(r, qTarget), idx }))
    .sort((a, b) => {
      if (a.s !== b.s) return a.s - b.s;
      if (!!b.r.common !== !!a.r.common) return b.r.common ? 1 : -1;
      const al = (a.r.kana?.[0] || '').length;
      const bl = (b.r.kana?.[0] || '').length;
      if (al !== bl) return al - bl;
      return a.idx - b.idx;
    })
    .map(x => x.r);
}

// Один SQL-запрос по конкретному термину (FTS с фоллбэком на LIKE).
async function runSearchTerm(term, limit) {
  const db = await getDictDb();
  const fts = await isFtsAvailable();

  if (fts) {
    const safe = term.replace(/"/g, '""');
    const match = `"${safe}"*`;
    try {
      const rows = await db.getAllAsync(
        `SELECT e.id, e.kanji, e.kana, e.common, e.pitch,
                GROUP_CONCAT(s.gloss_ru, ' | ') AS gloss_ru,
                GROUP_CONCAT(s.pos, ' ') AS pos
           FROM dict_fts f
           JOIN dict_entries e ON e.id = f.rowid
           JOIN dict_senses s ON s.entry_id = e.id
          WHERE dict_fts MATCH ?
          GROUP BY e.id
          ORDER BY e.common DESC, e.id ASC
          LIMIT ?`,
        [match, limit]
      );
      return rows.map(normalizeRow);
    } catch {}
  }

  const like = `%${term}%`;
  const rows = await db.getAllAsync(
    `SELECT e.id, e.kanji, e.kana, e.common, e.pitch,
            GROUP_CONCAT(s.gloss_ru, ' | ') AS gloss_ru,
            GROUP_CONCAT(s.pos, ' ') AS pos
       FROM dict_entries e
       JOIN dict_senses s ON s.entry_id = e.id
      WHERE e.kana LIKE ?
         OR (e.kanji IS NOT NULL AND e.kanji LIKE ?)
         OR s.gloss_ru LIKE ?
      GROUP BY e.id
      ORDER BY e.common DESC, e.id ASC
      LIMIT ?`,
    [like, like, like, limit]
  );
  return rows.map(normalizeRow);
}

export async function searchDict(query, limit = 100) {
  const q = (query || '').trim();
  if (!q) return [];

  const script = detectScript(q);
  const terms = [q];
  let scoreTarget = q;

  // Ромадзи/кириллица → кана. Добавляем кану первым термином и считаем
  // релевантность по кане (это то, что пользователь имел в виду).
  if (script === 'cyrillic') {
    const kana = cyrillicToKana(q);
    if (kana && kana !== q) {
      terms.unshift(kana);
      scoreTarget = kana;
    }
  } else if (script === 'romaji') {
    const kana = romajiToKana(q);
    if (kana && kana !== q) {
      terms.unshift(kana);
      scoreTarget = kana;
    }
  }

  // Просим с запасом, чтобы после сортировки точные совпадения
  // не вылетели за LIMIT.
  const expandedLimit = Math.max(limit * 3, 200);

  const collected = [];
  const seenIds = new Set();
  for (const term of terms) {
    let rows = [];
    try { rows = await runSearchTerm(term, expandedLimit); } catch { rows = []; }
    for (const r of rows) {
      if (!seenIds.has(r.id)) {
        seenIds.add(r.id);
        collected.push(r);
      }
    }
  }

  return sortByRelevance(collected, scoreTarget).slice(0, limit);
}

export async function searchAllDict(query, limit = 100) {
  const q = (query || '').trim();
  if (!q) return [];

  const [builtin, user] = await Promise.all([
    searchDict(q, limit).catch(() => []),
    searchUserWords(q, Math.min(limit, 50)).catch(() => []),
  ]);

  return [...user, ...builtin].slice(0, limit);
}

export async function getByKanaRow(rowChars, limit = 500) {
  if (!rowChars || rowChars.length === 0) return [];
  const db = await getDictDb();
  const placeholders = rowChars.map(() => '?').join(',');
  const rows = await db.getAllAsync(
    `SELECT e.id, e.kanji, e.kana, e.common, e.pitch,
            GROUP_CONCAT(s.gloss_ru, ' | ') AS gloss_ru,
            GROUP_CONCAT(s.pos, ' ') AS pos
       FROM dict_entries e
       JOIN dict_senses s ON s.entry_id = e.id
      WHERE e.first_kana IN (${placeholders})
      GROUP BY e.id
      ORDER BY e.common DESC, e.id ASC
      LIMIT ?`,
    [...rowChars, limit]
  );
  return rows.map(normalizeRow);
}

export async function getKanaRowCount(rowChars) {
  if (!rowChars || rowChars.length === 0) return 0;
  const db = await getDictDb();
  const placeholders = rowChars.map(() => '?').join(',');
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM dict_entries WHERE first_kana IN (${placeholders})`,
    rowChars
  );
  return row?.c || 0;
}

export async function getExamplesForKana(char, limit = 5) {
  if (!char) return [];
  const db = await getDictDb();
  const rows = await db.getAllAsync(
    `SELECT e.id, e.kanji, e.kana, e.common, e.pitch,
            GROUP_CONCAT(s.gloss_ru, ' | ') AS gloss_ru,
            GROUP_CONCAT(s.pos, ' ') AS pos
       FROM dict_entries e
       JOIN dict_senses s ON s.entry_id = e.id
      WHERE e.first_kana = ?
      GROUP BY e.id
      ORDER BY e.common DESC, LENGTH(e.kana) ASC, e.id ASC
      LIMIT ?`,
    [char, limit]
  );
  return rows.map(normalizeRow);
}

export async function getSymbolCount(char) {
  if (!char) return 0;
  const db = await getDictDb();
  const row = await db.getFirstAsync(
    'SELECT COUNT(*) AS c FROM dict_entries WHERE first_kana = ?',
    [char]
  );
  return row?.c || 0;
}

const examplesCache = new Map();
const EXAMPLES_CACHE_MAX = 300;

export function getCachedExamplesForKana(char, limit = 5) {
  if (!char) return Promise.resolve([]);
  const key = `${char}:${limit}`;
  if (examplesCache.has(key)) return examplesCache.get(key);

  const promise = getExamplesForKana(char, limit).catch((e) => {
    examplesCache.delete(key);
    throw e;
  });

  if (examplesCache.size >= EXAMPLES_CACHE_MAX) examplesCache.clear();
  examplesCache.set(key, promise);
  return promise;
}

export async function getDictSize() {
  if (sizeCache !== null) return sizeCache;
  const db = await getDictDb();
  const row = await db.getFirstAsync('SELECT COUNT(*) AS c FROM dict_entries');
  sizeCache = row?.c || 0;
  return sizeCache;
}