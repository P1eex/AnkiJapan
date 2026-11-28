// src/dict/rows.js
import { HIRAGANA, KATAKANA } from '../data/kana';
import { getDictDb } from './index';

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

export function parseList(v) {
  if (Array.isArray(v)) return v.filter(Boolean);
  if (typeof v === 'string' && v.trim()) {
    try {
      const p = JSON.parse(v);
      if (Array.isArray(p)) return p.filter(Boolean);
    } catch {}
    return [v];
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

// char = null → весь ряд; char = 'あ' → только этот символ.
export async function getEntriesByKanaRow(type, row, limit = 200, char = null) {
  const tiles = ROWS[type];
  const tile = [...tiles.basic, ...tiles.voiced].find(t => t.row === row);
  if (!tile || !tile.chars.length) return [];
  const chars = char ? [char] : tile.chars;
  const set = new Set(chars);
  const s = await getSchema();
  const conds = [];
  const params = [];
  for (const c of chars) {
    if (s.hasFirstKana) { conds.push('e.first_kana LIKE ?'); params.push(c + '%'); }
    conds.push('e.kana LIKE ?'); params.push('%' + c + '%');
  }
  const candidates = await s.db.getAllAsync(
    `SELECT e.rowid AS rid, e.* FROM dict_entries e WHERE ${conds.join(' OR ')} LIMIT 6000`,
    params
  );
  const filtered = [];
  for (const r of candidates) {
    const primary = parseList(r.kana)[0] || r.first_kana || '';
    if (primary && set.has(primary[0])) {
      filtered.push(shape(r));
      if (filtered.length >= limit) break;
    }
  }
  return attachGloss(filtered);
}