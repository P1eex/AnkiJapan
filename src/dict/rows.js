// src/dict/rows.js
import { HIRAGANA, KATAKANA } from '../data/kana';
import { getDictDb } from './index';
import { searchUserWords, getUserWords } from '../userDict';
import { detectScript, romajiToKana, cyrillicToKana } from '../utils/transliterate';

export const BASIC_ORDER = ['vowels', 'k', 's', 't', 'n', 'h', 'm', 'y', 'r', 'w', 'nn'];
export const VOICED_ORDER = ['g', 'z', 'd', 'b', 'p'];

export const ROW_NAMES = {
  vowels: 'Гласные', k: 'К', s: 'С', t: 'Т', n: 'Н', h: 'Х', m: 'М',
  y: 'Я', r: 'Р', w: 'В', nn: 'Н (ん)',
  g: 'Г', z: 'ДЗ', d: 'Д', b: 'Б', p: 'П',
};

function groupRows(list) {
  const map = new Map();
  for (const k of list) {
    if (!map.has(k.row)) map.set(k.row, []);
    map.get(k.row).push(k.char);
  }
  const toTile = (row) => {
    const chars = map.get(row) || [];
    return { row, chars, preview: chars.slice(0, 5).join(''), name: ROW_NAMES[row] || row };
  };
  return {
    basic: BASIC_ORDER.filter(r => map.has(r)).map(toTile),
    voiced: VOICED_ORDER.filter(r => map.has(r)).map(toTile),
  };
}

export const ROWS = {
  hiragana: groupRows(HIRAGANA),
  katakana: groupRows(KATAKANA),
};

// Как в исходном splitVariants: делим по запятой, trim, без дублей.
export function parseList(v) {
  if (Array.isArray(v)) {
    const seen = new Set();
    const out = [];
    for (const raw of v) {
      const s = String(raw ?? '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
    return out;
  }
  if (typeof v === 'string' && v.trim()) {
    try {
      const p = JSON.parse(v);
      if (Array.isArray(p)) return parseList(p);
    } catch {}
    const seen = new Set();
    const out = [];
    for (const raw of v.split(',')) {
      const s = raw.trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
    return out;
  }
  return [];
}

let schemaPromise = null;
function getSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const db = await getDictDb();
      const ent = await db.getAllAsync('PRAGMA table_info(dict_entries)');
      const entNames = ent.map(c => c.name);
      let senNames = [];
      try {
        const sen = await db.getAllAsync('PRAGMA table_info(dict_senses)');
        senNames = sen.map(c => c.name);
      } catch {}
      const fk =
        senNames.find(n => /entry/i.test(n)) ||
        senNames.find(n => n.endsWith('_id') && n !== 'id') ||
        null;
      const gloss =
        senNames.find(n => /gloss_ru/i.test(n)) ||
        senNames.find(n => /gloss/i.test(n)) ||
        senNames.find(n => /(^ru$|_ru$|ru_)/i.test(n)) ||
        senNames.find(n => /text|meaning|translation/i.test(n)) ||
        null;
      return {
        db,
        hasGlossCol: entNames.includes('gloss_ru'),
        hasFirstKana: entNames.includes('first_kana'),
        senses: fk && gloss ? { fk, gloss } : null,
      };
    })();
  }
  return schemaPromise;
}

async function attachGloss(entries) {
  const s = await getSchema();
  if (!entries.length) return entries;
  if (!s.senses) {
    return entries.map(e => ({ ...e, gloss_ru: e.gloss_ru || '' }));
  }
  const ids = entries.map(e => e.rid);
  const placeholders = ids.map(() => '?').join(',');
  const rows = await s.db.getAllAsync(
    `SELECT ${s.senses.fk} AS eid, ${s.senses.gloss} AS g FROM dict_senses WHERE ${s.senses.fk} IN (${placeholders})`,
    ids
  );
  const map = new Map();
  for (const r of rows) {
    if (!r.g) continue;
    const prev = map.get(r.eid);
    map.set(r.eid, prev ? prev + '; ' + r.g : r.g);
  }
  return entries.map(e => ({ ...e, gloss_ru: map.get(e.rid) || e.gloss_ru || '' }));
}

function shape(row) {
  return {
    rid: row.rid,
    kanji: parseList(row.kanji),
    kana: parseList(row.kana),
    pitch: row.pitch || null,
    gloss_ru: row.gloss_ru || '',
  };
}

export async function searchDictionary(query, limit = 120) {
  const q = (query || '').trim();
  if (!q) return [];
  const s = await getSchema();
  let rows = [];
  try {
    rows = await s.db.getAllAsync(
      `SELECT e.rowid AS rid, e.* FROM dict_fts f JOIN dict_entries e ON e.rowid = f.rowid WHERE dict_fts MATCH ? LIMIT ?`,
      [q + '*', limit]
    );
  } catch {
    rows = [];
  }
  if (!rows.length) {
    const like = '%' + q + '%';
    rows = await s.db.getAllAsync(
      `SELECT e.rowid AS rid, e.* FROM dict_entries e WHERE e.kanji LIKE ? OR e.kana LIKE ? OR e.first_kana LIKE ? LIMIT ?`,
      [like, like, like, limit]
    );
  }
  return attachGloss(rows.map(shape));
}

function buildRowWhere(s, chars) {
  const conds = [];
  const params = [];
  if (s.hasFirstKana) {
    for (const c of chars) {
      conds.push('first_kana LIKE ?');
      params.push(c + '%');
    }
  } else {
    for (const c of chars) {
      conds.push('kana LIKE ?');
      params.push(c + '%');
    }
  }
  return { where: conds.length ? conds.join(' OR ') : '1=0', params };
}

// limit <= 0 или null → без ограничения (все слова ряда/символа)
export async function getEntriesByKanaRow(type, rowId, opts = {}) {
  const { limit = 100, offset = 0, char = null } = opts;
  const tiles = ROWS[type];
  const tile = [...tiles.basic, ...tiles.voiced].find(t => t.row === rowId);
  if (!tile || !tile.chars.length) return [];
  const chars = char ? [char] : tile.chars;
  const s = await getSchema();
  const { where, params } = buildRowWhere(s, chars);
  const unlimited = !Number.isFinite(limit) || limit <= 0;
  const sql =
    `SELECT e.rowid AS rid, e.* FROM dict_entries e WHERE ${where} ORDER BY e.rowid` +
    (unlimited ? '' : ' LIMIT ? OFFSET ?');
  const sqlParams = unlimited ? params : [...params, limit, offset];
  const rows = await s.db.getAllAsync(sql, sqlParams);
  return attachGloss(rows.map(shape));
}

export async function getKanaRowCount(type, rowId, char = null) {
  const tiles = ROWS[type];
  const tile = [...tiles.basic, ...tiles.voiced].find(t => t.row === rowId);
  if (!tile || !tile.chars.length) return 0;
  const chars = char ? [char] : tile.chars;
  const s = await getSchema();
  const { where, params } = buildRowWhere(s, chars);
  const row = await s.db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM dict_entries WHERE ${where}`,
    params
  );
  return row?.c ?? 0;
}

// ==================================================================
// Объединённый поиск: свои слова + встроенный словарь,
// сортировка по релевантности (точное → префикс → вхождение → перевод).
// ==================================================================

function userToEntry(w) {
  return {
    rid: 'user-' + w.id,
    id: w.id,
    source: 'user',
    kanji: Array.isArray(w.kanji) ? w.kanji : (w.kanji ? [w.kanji] : []),
    kana: Array.isArray(w.kana) ? w.kana : (w.kana ? [w.kana] : []),
    pitch: w.pitch || null,
    gloss_ru: w.gloss_ru || '',
    notes: w.notes || '',
  };
}

function queryToKana(q) {
  const script = detectScript(q);
  if (script === 'cyrillic') return cyrillicToKana(q) || q;
  if (script === 'romaji') return romajiToKana(q) || q;
  return q;
}

function relevanceScore(entry, qRaw, qKana) {
  const rl = qRaw.toLowerCase();
  const kl = qKana.toLowerCase();
  const kana = (entry.kana || []).map(s => String(s).toLowerCase());
  const kanji = (entry.kanji || []).map(s => String(s).toLowerCase());
  const gloss = String(entry.gloss_ru || '').toLowerCase();
  if (kanji.some(v => v === rl) || kana.some(v => v === kl || v === rl)) return 0;
  if (kanji.some(v => v.startsWith(rl)) || kana.some(v => v.startsWith(kl) || v.startsWith(rl))) return 1;
  if (kana.some(v => v.includes(kl) || v.includes(rl)) || kanji.some(v => v.includes(rl))) return 2;
  if (gloss.includes(rl)) return 3;
  return 4;
}

function sortMerged(entries, qRaw, qKana) {
  return entries
    .map((e, i) => ({ e, s: relevanceScore(e, qRaw, qKana), i }))
    .sort((a, b) => {
      if (a.s !== b.s) return a.s - b.s;
      const al = (a.e.kana?.[0] || '').length;
      const bl = (b.e.kana?.[0] || '').length;
      if (al !== bl) return al - bl;
      const au = a.e.source === 'user' ? 0 : 1;
      const bu = b.e.source === 'user' ? 0 : 1;
      if (au !== bu) return au - bu;
      return a.i - b.i;
    })
    .map(x => x.e);
}

export async function searchAllDictionary(query, limit = 120) {
  const q = (query || '').trim();
  if (!q) return [];
  const qKana = queryToKana(q);
  const [builtin, user] = await Promise.all([
    searchDictionary(q, limit * 2).catch(() => []),
    searchUserWords(q, limit).catch(() => []),
  ]);
  const merged = [
    ...user.map(userToEntry),
    ...builtin.map(b => ({ ...b, source: 'builtin' })),
  ];
  const seen = new Set();
  const uniq = merged.filter(e => (seen.has(e.rid) ? false : (seen.add(e.rid), true)));
  return sortMerged(uniq, q, qKana).slice(0, limit);
}

export async function getEntriesByKanaRowAll(type, rowId, opts = {}) {
  const builtin = await getEntriesByKanaRow(type, rowId, opts);
  const tiles = ROWS[type];
  const tile = [...tiles.basic, ...tiles.voiced].find(t => t.row === rowId);
  const chars = opts.char ? [opts.char] : (tile?.chars || []);
  const set = new Set(chars);
  let user = [];
  try {
    const all = await getUserWords(2000);
    user = all
      .map(userToEntry)
      .filter(e => {
        const first = (e.kana[0] || '')[0];
        return first && set.has(first);
      });
  } catch {}
  return [...user, ...builtin.map(b => ({ ...b, source: 'builtin' }))];
}