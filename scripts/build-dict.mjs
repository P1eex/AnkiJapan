// scripts/build-dict.mjs
// Собирает dict.sqlite из jmdict-rus-*.json (jmdict-simplified).
// Дополнительно подтягивает тональные ударения из Kanjium accents.txt.
// Запуск: node scripts/build-dict.mjs
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const DATA_DIR = path.join(process.cwd(), 'scripts', 'data');
const OUTPUT = path.join(DATA_DIR, 'dict.sqlite');

// ---------- 1. Находим JSON ----------
const files = fs.readdirSync(DATA_DIR);
const jsonFile = files.find((f) => /^jmdict-rus-.*\.json$/.test(f));
if (!jsonFile) {
  console.error('Не найден jmdict-rus-*.json в', DATA_DIR);
  console.error('Найдено:', files.join(', ') || '(пусто)');
  process.exit(1);
}
const jsonPath = path.join(DATA_DIR, jsonFile);
const srcStat = fs.statSync(jsonPath);
console.log(`Читаю ${jsonFile} (${(srcStat.size / 1024 / 1024).toFixed(1)} MB)...`);

// ---------- 2. Парсим JMdict ----------
const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const words = Array.isArray(data) ? data : data.words;
if (!Array.isArray(words)) {
  console.error('Не удалось найти массив words в JSON');
  process.exit(1);
}
console.log(`Записей в JSON: ${words.length}`);

// ---------- 2.5 Парсим Kanjium accents.txt ----------
const accentsPath = path.join(DATA_DIR, 'accents.txt');
const pitchMap = new Map();

function countMoras(reading) {
  let count = 0;
  let i = 0;
  while (i < reading.length) {
    const ch = reading[i];
    const next = reading[i + 1];
    if (ch === 'ー' || ch === '－') {
      i++;
      continue;
    }
    if (next && 'ゃゅょャュョ'.includes(next)) {
      count++;
      i += 2;
      continue;
    }
    count++;
    i++;
  }
  return count;
}

function accentToPattern(reading, accentNum) {
  const moraCount = countMoras(reading);
  if (moraCount <= 0) return null;

  if (accentNum === 0) {
    return 'L' + 'H'.repeat(Math.max(0, moraCount - 1));
  }
  if (accentNum === 1) {
    return 'H' + 'L'.repeat(Math.max(0, moraCount - 1));
  }
  let pattern = 'L';
  for (let i = 1; i < moraCount; i++) {
    pattern += i < accentNum ? 'H' : 'L';
  }
  return pattern;
}

if (fs.existsSync(accentsPath)) {
  console.log('Читаю accents.txt...');
  const lines = fs.readFileSync(accentsPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 3) continue;
    const reading = parts[parts.length - 2];
    const accentNum = parseInt(parts[parts.length - 1], 10);
    if (!reading || isNaN(accentNum)) continue;
    const pattern = accentToPattern(reading, accentNum);
    if (!pattern) continue;
    if (!pitchMap.has(reading)) {
      pitchMap.set(reading, pattern);
    }
  }
  console.log(`Загружено тонов: ${pitchMap.size}`);
} else {
  console.log('accents.txt не найден, тона будут только из встроенного списка');
}

// ---------- 3. Создаём SQLite ----------
if (fs.existsSync(OUTPUT)) fs.unlinkSync(OUTPUT);
const db = new Database(OUTPUT);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

db.exec(`
  CREATE TABLE dict_entries (
    id INTEGER PRIMARY KEY,
    kanji TEXT,
    kana TEXT NOT NULL,
    first_kana TEXT,
    common INTEGER DEFAULT 0,
    pitch TEXT
  );
  CREATE TABLE dict_senses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL,
    gloss_ru TEXT NOT NULL,
    pos TEXT
  );
  CREATE VIRTUAL TABLE dict_fts USING fts5(
    kanji, kana, gloss_ru
  );
  CREATE INDEX idx_entries_first_kana ON dict_entries(first_kana);
  CREATE INDEX idx_entries_kana ON dict_entries(kana);
  CREATE INDEX idx_senses_entry ON dict_senses(entry_id);
`);

const insertEntry = db.prepare(
  'INSERT INTO dict_entries (id, kanji, kana, first_kana, common, pitch) VALUES (?, ?, ?, ?, ?, ?)'
);
const insertSense = db.prepare(
  'INSERT INTO dict_senses (entry_id, gloss_ru, pos) VALUES (?, ?, ?)'
);
const insertFts = db.prepare(
  'INSERT INTO dict_fts (rowid, kanji, kana, gloss_ru) VALUES (?, ?, ?, ?)'
);

let entryCount = 0;
let senseCount = 0;
let skippedNoRu = 0;
let withPitch = 0;

db.transaction(() => {
  for (const word of words) {
    const id = parseInt(word.id, 10);
    if (!id) continue;

    const kanji = word.kanji?.map((k) => k.text).join(', ') || null;
    const kana = word.kana?.map((k) => k.text).join(', ');
    if (!kana) continue;

    const firstKana = word.kana?.[0]?.text?.[0] || '';
    const isCommon =
      word.kanji?.some((k) => k.common) ||
      word.kana?.some((k) => k.common)
        ? 1
        : 0;

    let pitch = null;
    for (const k of word.kana || []) {
      const found = pitchMap.get(k.text);
      if (found) {
        pitch = found;
        break;
      }
    }
    if (pitch) withPitch++;

    const ruGlosses = [];
    const senseRows = [];
    for (const sense of word.sense || []) {
      const texts = (sense.gloss || [])
        .filter((g) => g.lang === 'rus')
        .map((g) => g.text)
        .filter(Boolean);
      if (texts.length === 0) continue;
      const gloss = texts.join('; ');
      const pos = JSON.stringify(sense.partOfSpeech || []);
      senseRows.push({ gloss, pos });
      ruGlosses.push(gloss);
    }

    if (senseRows.length === 0) {
      skippedNoRu++;
      continue;
    }

    insertEntry.run(id, kanji, kana, firstKana, isCommon, pitch);
    entryCount++;

    for (const row of senseRows) {
      insertSense.run(id, row.gloss, row.pos);
      senseCount++;
    }
    insertFts.run(id, kanji || '', kana, ruGlosses.join(' '));
  }
})();

const entriesWithRu = db
  .prepare('SELECT COUNT(DISTINCT entry_id) AS c FROM dict_senses')
  .get();
const topKana = db
  .prepare(
    'SELECT first_kana, COUNT(*) AS c FROM dict_entries GROUP BY first_kana ORDER BY c DESC LIMIT 10'
  )
  .all();

db.close();

console.log('---');
console.log(`Статей с русским переводом: ${entryCount}`);
console.log(`Значений (senses):          ${senseCount}`);
console.log(`Пропущено (нет ru):         ${skippedNoRu}`);
console.log(`С тоном:                    ${withPitch}`);
console.log(`Уникальных entry_id:        ${entriesWithRu.c}`);
console.log(
  'Топ первых кана:',
  topKana.map((r) => `${r.first_kana}(${r.c})`).join(', ')
);

const outStat = fs.statSync(OUTPUT);
console.log(
  `\nГотово: ${OUTPUT}\nРазмер:  ${(outStat.size / 1024 / 1024).toFixed(1)} MB`
);