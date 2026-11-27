// src/db/index.js
import * as SQLite from 'expo-sqlite';
import { ALL_KANA } from '../data/kana';

let dbPromise = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('ankijapan.db');
      await migrate(db);
      await seedKana(db);
      return db;
    })();
  }
  return dbPromise;
}

async function migrate(db) {
  let version = (await db.getFirstAsync('PRAGMA user_version'))?.user_version ?? 0;

  if (version < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS kana (id TEXT PRIMARY KEY, char TEXT NOT NULL, romaji TEXT NOT NULL, type TEXT NOT NULL, row TEXT NOT NULL, learned INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS decks (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, deck_id TEXT NOT NULL, front TEXT NOT NULL, back TEXT NOT NULL, reading TEXT, notes TEXT, due INTEGER, stability REAL, difficulty REAL, elapsed_days INTEGER, scheduled_days INTEGER, reps INTEGER DEFAULT 0, lapses INTEGER DEFAULT 0, state INTEGER DEFAULT 0, last_review INTEGER, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, card_id TEXT NOT NULL, rating INTEGER NOT NULL, reviewed_at INTEGER NOT NULL, duration_ms INTEGER);
      CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(due);
      CREATE INDEX IF NOT EXISTS idx_kana_type ON kana(type);
      PRAGMA user_version = 1;
    `);
    version = 1;
  }

  if (version < 2) {
    const cols = await db.getAllAsync('PRAGMA table_info(kana)');
    if (!cols.some(c => c.name === 'russian')) {
      await db.execAsync('ALTER TABLE kana ADD COLUMN russian TEXT');
    }
    await db.withTransactionAsync(async () => {
      for (const k of ALL_KANA) {
        await db.runAsync('UPDATE kana SET russian = ? WHERE id = ?', [k.russian, k.id]);
      }
    });
    await db.execAsync('PRAGMA user_version = 2');
    version = 2;
  }

  if (version < 3) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, kind TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, total INTEGER NOT NULL DEFAULT 0, good INTEGER NOT NULL DEFAULT 0, excellent INTEGER NOT NULL DEFAULT 0, close INTEGER NOT NULL DEFAULT 0, bad INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0, meta TEXT);
      CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, session_id TEXT, kana_id TEXT, kana_char TEXT, kind TEXT NOT NULL, result TEXT, duration_ms INTEGER, recognized TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT, created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_sessions_kind ON sessions(kind, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_attempts_kana ON attempts(kana_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_attempts_session ON attempts(session_id);
      CREATE INDEX IF NOT EXISTS idx_events_type ON events(type, created_at DESC);
      PRAGMA user_version = 3;
    `);
    version = 3;
  }

  if (version < 4) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS user_words (id TEXT PRIMARY KEY, kanji TEXT, kana TEXT NOT NULL, gloss_ru TEXT NOT NULL, notes TEXT, pitch TEXT, first_kana TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_user_words_first_kana ON user_words(first_kana);
      CREATE INDEX IF NOT EXISTS idx_user_words_created ON user_words(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_user_words_updated ON user_words(updated_at DESC);
      PRAGMA user_version = 4;
    `);
    version = 4;
  }

  if (version < 5) {
    const deckCols = await db.getAllAsync('PRAGMA table_info(decks)');
    if (!deckCols.some(c => c.name === 'updated_at')) await db.execAsync('ALTER TABLE decks ADD COLUMN updated_at INTEGER');
    if (!deckCols.some(c => c.name === 'description')) await db.execAsync('ALTER TABLE decks ADD COLUMN description TEXT');
    const cardCols = await db.getAllAsync('PRAGMA table_info(cards)');
    if (!cardCols.some(c => c.name === 'source')) await db.execAsync('ALTER TABLE cards ADD COLUMN source TEXT');
    if (!cardCols.some(c => c.name === 'entry_id')) await db.execAsync('ALTER TABLE cards ADD COLUMN entry_id TEXT');
    if (!cardCols.some(c => c.name === 'updated_at')) await db.execAsync('ALTER TABLE cards ADD COLUMN updated_at INTEGER');
    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_cards_deck_due ON cards(deck_id, due);
      CREATE INDEX IF NOT EXISTS idx_cards_deck_state ON cards(deck_id, state);
      CREATE INDEX IF NOT EXISTS idx_cards_source_entry ON cards(source, entry_id);
      CREATE INDEX IF NOT EXISTS idx_reviews_card ON reviews(card_id, reviewed_at DESC);
      UPDATE decks SET updated_at = created_at WHERE updated_at IS NULL;
      PRAGMA user_version = 5;
    `);
    version = 5;
  }

  if (version < 6) {
    const cardCols = await db.getAllAsync('PRAGMA table_info(cards)');
    if (!cardCols.some(c => c.name === 'kanji')) await db.execAsync('ALTER TABLE cards ADD COLUMN kanji TEXT');
    await db.execAsync(`
      UPDATE cards SET kanji = front, front = reading
       WHERE reading IS NOT NULL AND TRIM(reading) != '' AND front != reading AND (kanji IS NULL OR kanji = '');
      PRAGMA user_version = 6;
    `);
    version = 6;
  }

  if (version < 7) {
    const cardCols = await db.getAllAsync('PRAGMA table_info(cards)');
    if (!cardCols.some(c => c.name === 'katakana')) await db.execAsync('ALTER TABLE cards ADD COLUMN katakana TEXT');
    await db.execAsync('PRAGMA user_version = 7');
    version = 7;
  }

  if (version < 8) {
    const cardCols = await db.getAllAsync('PRAGMA table_info(cards)');
    if (!cardCols.some(c => c.name === 'pitch')) await db.execAsync('ALTER TABLE cards ADD COLUMN pitch TEXT');
    await db.execAsync('PRAGMA user_version = 8');
    version = 8;
  }

  if (version < 9) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS achievements (
        id TEXT PRIMARY KEY,
        earned_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_achievements_earned ON achievements(earned_at DESC);
      PRAGMA user_version = 9;
    `);
    version = 9;
  }

  if (version < 10) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS all_srs (
        card_id TEXT PRIMARY KEY,
        due INTEGER,
        stability REAL DEFAULT 0,
        difficulty REAL DEFAULT 0,
        elapsed_days INTEGER DEFAULT 0,
        scheduled_days INTEGER DEFAULT 0,
        reps INTEGER DEFAULT 0,
        lapses INTEGER DEFAULT 0,
        state INTEGER DEFAULT 0,
        last_review INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_all_srs_due ON all_srs(due);
      PRAGMA user_version = 10;
    `);
    version = 10;
  }

  if (version < 11) {
    const cardCols = await db.getAllAsync('PRAGMA table_info(cards)');
    if (!cardCols.some(c => c.name === 'card_type')) {
      await db.execAsync("ALTER TABLE cards ADD COLUMN card_type TEXT DEFAULT 'word'");
    }
    await db.execAsync('PRAGMA user_version = 11');
    version = 11;
  }

  // v12: добавить дакутэн/хандакутэн-каны без потери learned-флагов.
  // INSERT OR IGNORE — старые id не тронутся, новые добавятся.
  if (version < 12) {
    await db.withTransactionAsync(async () => {
      for (const k of ALL_KANA) {
        await db.runAsync(
          'INSERT OR IGNORE INTO kana (id, char, romaji, russian, type, row, learned) VALUES (?, ?, ?, ?, ?, ?, 0)',
          [k.id, k.char, k.romaji, k.russian, k.type, k.row]
        );
      }
    });
    await db.execAsync('PRAGMA user_version = 12');
    version = 12;
  }
}

async function seedKana(db) {
  const row = await db.getFirstAsync('SELECT COUNT(*) AS c FROM kana');
  if (row.c > 0) return;
  await db.withTransactionAsync(async () => {
    for (const k of ALL_KANA) {
      await db.runAsync(
        'INSERT OR IGNORE INTO kana (id, char, romaji, russian, type, row, learned) VALUES (?, ?, ?, ?, ?, ?, 0)',
        [k.id, k.char, k.romaji, k.russian, k.type, k.row]
      );
    }
  });
}