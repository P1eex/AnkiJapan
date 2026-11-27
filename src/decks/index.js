// src/decks/index.js
import { getDb } from '../db';
import { schedule, State, Rating } from '../srs';

export const ALL_DECK_ID = '__all__';
const ALL_DECK_NAME = 'Царь-колода';
const ADD_BATCH_SIZE = 200;

function uid(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function isKatakana(str) {
  if (!str) return false;
  return /[\u30A0-\u30FF]/.test(str);
}

function isHiragana(str) {
  if (!str) return false;
  return /[\u3040-\u309F]/.test(str);
}

function splitKana(kanaArr) {
  if (!Array.isArray(kanaArr) || kanaArr.length === 0) {
    return { hiragana: null, katakana: null };
  }
  let hiragana = null;
  let katakana = null;
  for (const k of kanaArr) {
    const s = String(k || '').trim();
    if (!s) continue;
    if (!hiragana && isHiragana(s)) hiragana = s;
    if (!katakana && isKatakana(s)) katakana = s;
  }
  if (!hiragana && katakana) return { hiragana: katakana, katakana: null };
  if (hiragana && katakana && hiragana === katakana) return { hiragana, katakana: null };
  return { hiragana, katakana };
}

const DEDUP_INNER = `
  SELECT MIN(id) FROM cards
  GROUP BY
    CASE
      WHEN source IS NOT NULL AND entry_id IS NOT NULL
        THEN source || ':' || entry_id
      ELSE
        'manual:' || front || '|' || back
    END
`;

function normalizeAllSrsRow(row) {
  if (!row) return row;
  const { s_due, ...rest } = row;
  return {
    ...rest,
    due: s_due || Date.now(),
    state: rest.state ?? 0,
    stability: rest.stability ?? 0,
    difficulty: rest.difficulty ?? 0,
    elapsed_days: rest.elapsed_days ?? 0,
    scheduled_days: rest.scheduled_days ?? 0,
    reps: rest.reps ?? 0,
    lapses: rest.lapses ?? 0,
    last_review: rest.last_review ?? null,
  };
}

// ---------- Колоды ----------

export async function createDeck({ name, description = null }) {
  const n = String(name || '').trim();
  if (!n) throw new Error('Нужно название колоды');
  if (n === ALL_DECK_NAME) throw new Error('Это зарезервированное имя');
  const db = await getDb();
  const now = Date.now();
  const id = uid('d_');
  await db.runAsync(
    'INSERT INTO decks (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [id, n, description || null, now, now]
  );
  return id;
}

export async function updateDeck(id, patch) {
  if (id === ALL_DECK_ID) throw new Error('Нельзя изменить царь-колоду');
  const db = await getDb();
  const current = await db.getFirstAsync('SELECT * FROM decks WHERE id = ?', [id]);
  if (!current) throw new Error('Колода не найдена');
  const name = patch.name !== undefined ? String(patch.name).trim() : current.name;
  if (!name) throw new Error('Нужно название колоды');
  const description =
    patch.description !== undefined
      ? (String(patch.description).trim() || null)
      : current.description;
  await db.runAsync(
    'UPDATE decks SET name = ?, description = ?, updated_at = ? WHERE id = ?',
    [name, description, Date.now(), id]
  );
}

export async function deleteDeck(id) {
  if (id === ALL_DECK_ID) throw new Error('Нельзя удалить царь-колоду');
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM reviews WHERE card_id IN (SELECT id FROM cards WHERE deck_id = ?)', [id]);
    await db.runAsync('DELETE FROM all_srs WHERE card_id IN (SELECT id FROM cards WHERE deck_id = ?)', [id]);
    await db.runAsync('DELETE FROM cards WHERE deck_id = ?', [id]);
    await db.runAsync('DELETE FROM decks WHERE id = ?', [id]);
  });
}

export async function getDeck(id) {
  if (id === ALL_DECK_ID) {
    const stats = await getDeckStats(ALL_DECK_ID);
    if (stats.total === 0) return null;
    return {
      id: ALL_DECK_ID,
      name: ALL_DECK_NAME,
      description: 'Все слова из всех колод',
      created_at: null,
      updated_at: null,
      isVirtual: true,
    };
  }
  const db = await getDb();
  return db.getFirstAsync('SELECT * FROM decks WHERE id = ?', [id]);
}

export async function getDecks() {
  const db = await getDb();
  const now = Date.now();
  const real = await db.getAllAsync(
    `SELECT d.id, d.name, d.description, d.created_at, d.updated_at,
            COUNT(c.id) AS total,
            COALESCE(SUM(CASE WHEN c.state = 0 THEN 1 ELSE 0 END), 0) AS new,
            COALESCE(SUM(CASE WHEN c.state != 0 AND c.due <= ? THEN 1 ELSE 0 END), 0) AS due,
            COALESCE(SUM(CASE WHEN c.state IN (1, 3) THEN 1 ELSE 0 END), 0) AS learning,
            MAX(c.last_review) AS last_review
       FROM decks d
       LEFT JOIN cards c ON c.deck_id = d.id
      GROUP BY d.id
      ORDER BY d.updated_at DESC`,
    [now]
  );

  const all = await db.getFirstAsync(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN s.state IS NULL OR s.state = 0 THEN 1 ELSE 0 END), 0) AS new,
            COALESCE(SUM(CASE WHEN s.state IS NOT NULL AND s.state != 0 AND s.due <= ? THEN 1 ELSE 0 END), 0) AS due,
            COALESCE(SUM(CASE WHEN s.state IN (1, 3) THEN 1 ELSE 0 END), 0) AS learning,
            MAX(s.last_review) AS last_review
       FROM cards c
       LEFT JOIN all_srs s ON s.card_id = c.id
      WHERE c.id IN (${DEDUP_INNER})`,
    [now]
  );

  if (all && all.total > 0) {
    return [
      {
        id: ALL_DECK_ID,
        name: ALL_DECK_NAME,
        description: 'Все слова из всех колод',
        created_at: null,
        updated_at: null,
        total: all.total,
        new: all.new,
        due: all.due,
        learning: all.learning,
        last_review: all.last_review,
        isVirtual: true,
      },
      ...real,
    ];
  }
  return real;
}

export async function getDeckStats(deckId) {
  const db = await getDb();
  const now = Date.now();
  if (deckId === ALL_DECK_ID) {
    const row = await db.getFirstAsync(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN s.state IS NULL OR s.state = 0 THEN 1 ELSE 0 END), 0) AS new,
              COALESCE(SUM(CASE WHEN s.state IS NOT NULL AND s.state != 0 AND s.due <= ? THEN 1 ELSE 0 END), 0) AS due,
              COALESCE(SUM(CASE WHEN s.state IN (1, 3) THEN 1 ELSE 0 END), 0) AS learning,
              COALESCE(SUM(CASE WHEN s.state = 2 THEN 1 ELSE 0 END), 0) AS review
         FROM cards c
         LEFT JOIN all_srs s ON s.card_id = c.id
        WHERE c.id IN (${DEDUP_INNER})`,
      [now]
    );
    return row || { total: 0, new: 0, due: 0, learning: 0, review: 0 };
  }
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN state = 0 THEN 1 ELSE 0 END), 0) AS new,
            COALESCE(SUM(CASE WHEN state != 0 AND due <= ? THEN 1 ELSE 0 END), 0) AS due,
            COALESCE(SUM(CASE WHEN state IN (1, 3) THEN 1 ELSE 0 END), 0) AS learning,
            COALESCE(SUM(CASE WHEN state = 2 THEN 1 ELSE 0 END), 0) AS review
       FROM cards
      WHERE deck_id = ?`,
    [now, deckId]
  );
  return row || { total: 0, new: 0, due: 0, learning: 0, review: 0 };
}

export async function getNextDueDate(deckId) {
  const db = await getDb();
  if (deckId === ALL_DECK_ID) {
    const row = await db.getFirstAsync(
      `SELECT MIN(s.due) AS next_due
         FROM cards c
         JOIN all_srs s ON s.card_id = c.id
        WHERE c.id IN (${DEDUP_INNER})
          AND s.state != 0 AND s.due IS NOT NULL`
    );
    return row?.next_due || null;
  }
  const row = await db.getFirstAsync(
    'SELECT MIN(due) AS next_due FROM cards WHERE deck_id = ? AND state != 0 AND due IS NOT NULL',
    [deckId]
  );
  return row?.next_due || null;
}

export async function resetDeckProgress(deckId) {
  if (deckId === ALL_DECK_ID) {
    throw new Error('Сброс прогресса доступен только для отдельных колод');
  }
  const db = await getDb();
  const now = Date.now();
  await db.runAsync(
    `UPDATE cards
        SET due = ?, stability = 0, difficulty = 0, elapsed_days = 0,
            scheduled_days = 0, reps = 0, lapses = 0, state = 0,
            last_review = NULL, updated_at = ?
      WHERE deck_id = ?`,
    [now, now, deckId]
  );
  await db.runAsync('UPDATE decks SET updated_at = ? WHERE id = ?', [now, deckId]);
}

// ---------- Карточки ----------

export async function getCardById(id) {
  const db = await getDb();
  return db.getFirstAsync('SELECT * FROM cards WHERE id = ?', [id]);
}

export async function addCard({
  deckId,
  front,
  back,
  reading = null,
  kanji = null,
  katakana = null,
  notes = null,
  pitch = null,
  source = null,
  entryId = null,
  cardType = 'word',
}) {
  if (deckId === ALL_DECK_ID) throw new Error('Царь-колода виртуальная');
  const f = String(front || '').trim();
  const b = String(back || '').trim();
  if (!f || !b) throw new Error('Нужны лицевая и обратная сторона');
  const db = await getDb();
  if (source && entryId) {
    const existing = await db.getFirstAsync(
      'SELECT id FROM cards WHERE deck_id = ? AND source = ? AND entry_id = ?',
      [deckId, source, String(entryId)]
    );
    if (existing) return existing.id;
  }
  const now = Date.now();
  const id = uid('c_');
  await db.runAsync(
    `INSERT INTO cards
      (id, deck_id, front, back, reading, kanji, katakana, notes, pitch,
       due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
       state, last_review, created_at, source, entry_id, updated_at, card_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, NULL, ?, ?, ?, ?, ?)`,
    [
      id, deckId, f, b,
      reading || null,
      kanji || null,
      katakana || null,
      notes || null,
      pitch || null,
      now, now,
      source || null, entryId ? String(entryId) : null, now,
      cardType || 'word',
    ]
  );
  await db.runAsync('UPDATE decks SET updated_at = ? WHERE id = ?', [now, deckId]);
  return id;
}

export async function updateCard(id, patch) {
  const db = await getDb();
  const current = await db.getFirstAsync('SELECT * FROM cards WHERE id = ?', [id]);
  if (!current) throw new Error('Карточка не найдена');

  const front = patch.front !== undefined ? String(patch.front).trim() : current.front;
  const back = patch.back !== undefined ? String(patch.back).trim() : current.back;
  if (!front || !back) throw new Error('Нужны лицевая и обратная сторона');

  const reading = patch.reading !== undefined
    ? (String(patch.reading).trim() || null) : current.reading;
  const kanji = patch.kanji !== undefined
    ? (String(patch.kanji).trim() || null) : current.kanji;
  const katakana = patch.katakana !== undefined
    ? (String(patch.katakana).trim() || null) : current.katakana;
  const notes = patch.notes !== undefined
    ? (String(patch.notes).trim() || null) : current.notes;
  const pitch = patch.pitch !== undefined
    ? (String(patch.pitch).trim() || null) : current.pitch;
  const cardType = patch.cardType !== undefined
    ? String(patch.cardType) : current.card_type;

  const now = Date.now();
  await db.runAsync(
    `UPDATE cards
        SET front = ?, back = ?, reading = ?, kanji = ?, katakana = ?, notes = ?, pitch = ?, card_type = ?, updated_at = ?
      WHERE id = ?`,
    [front, back, reading, kanji, katakana, notes, pitch, cardType || 'word', now, id]
  );
  await db.runAsync('UPDATE decks SET updated_at = ? WHERE id = ?', [now, current.deck_id]);
  return id;
}

export async function addCardFromEntry(deckId, entry, source) {
  const kanjiArr = Array.isArray(entry.kanji) ? entry.kanji : [];
  const kanaArr = Array.isArray(entry.kana) ? entry.kana : [];
  const kanji = kanjiArr[0] || null;
  const { hiragana, katakana } = splitKana(kanaArr);
  const front = hiragana || kanji || String(entry.id);
  const back = String(entry.gloss_ru || '').trim() || '—';
  const reading = hiragana || katakana || null;
  const pitch = entry.pitch || null;

  return addCard({
    deckId, front, back, reading, kanji, katakana, pitch, source,
    entryId: entry.id,
  });
}

export async function addCardsFromEntries(deckId, entries, source, onProgress) {
  if (deckId === ALL_DECK_ID) throw new Error('Царь-колода виртуальная');
  if (!Array.isArray(entries) || entries.length === 0) {
    return { added: 0, skipped: 0 };
  }
  const db = await getDb();
  const now = Date.now();

  const existing = new Set();
  if (source) {
    const rows = await db.getAllAsync(
      'SELECT entry_id FROM cards WHERE deck_id = ? AND source = ? AND entry_id IS NOT NULL',
      [deckId, source]
    );
    for (const r of rows) if (r.entry_id) existing.add(String(r.entry_id));
  }

  let added = 0;
  let skipped = 0;
  const total = entries.length;

  for (let start = 0; start < total; start += ADD_BATCH_SIZE) {
    const chunk = entries.slice(start, start + ADD_BATCH_SIZE);

    await db.withTransactionAsync(async () => {
      for (const entry of chunk) {
        const entryIdStr = entry && entry.id != null ? String(entry.id) : null;
        if (source && entryIdStr && existing.has(entryIdStr)) { skipped++; continue; }

        const kanjiArr = Array.isArray(entry.kanji) ? entry.kanji : [];
        const kanaArr = Array.isArray(entry.kana) ? entry.kana : [];
        const kanji = kanjiArr[0] || null;
        const { hiragana, katakana } = splitKana(kanaArr);
        const front = hiragana || kanji || entryIdStr || '';
        const back = String(entry.gloss_ru || '').trim();
        const reading = hiragana || katakana || null;
        const pitch = entry.pitch || null;
        if (!front || !back) { skipped++; continue; }

        await db.runAsync(
          `INSERT INTO cards
            (id, deck_id, front, back, reading, kanji, katakana, notes, pitch,
             due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
             state, last_review, created_at, source, entry_id, updated_at, card_type)
           VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, 0, 0, 0, 0, 0, 0, NULL, ?, ?, ?, ?, 'word')`,
          [
            uid('c_'), deckId, front, back,
            reading, kanji, katakana, pitch,
            now, now,
            source || null, entryIdStr, now,
          ]
        );
        if (source && entryIdStr) existing.add(entryIdStr);
        added++;
      }
    });

    if (typeof onProgress === 'function') {
      try { onProgress(Math.min(start + ADD_BATCH_SIZE, total), total); } catch {}
    }

    await new Promise(r => setTimeout(r, 0));
  }

  await db.runAsync('UPDATE decks SET updated_at = ? WHERE id = ?', [now, deckId]);
  return { added, skipped };
}

export async function deleteCard(id) {
  const db = await getDb();
  const row = await db.getFirstAsync('SELECT deck_id FROM cards WHERE id = ?', [id]);
  if (!row) throw new Error('Карточка не найдена');
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM reviews WHERE card_id = ?', [id]);
    await db.runAsync('DELETE FROM all_srs WHERE card_id = ?', [id]);
    await db.runAsync('DELETE FROM cards WHERE id = ?', [id]);
  });
}

export async function getCardsInDeck(deckId, limit = 10000) {
  const db = await getDb();
  if (deckId === ALL_DECK_ID) {
    const rows = await db.getAllAsync(
      `SELECT c.*, s.due AS s_due, s.stability, s.difficulty, s.elapsed_days,
              s.scheduled_days, s.reps, s.lapses, s.state, s.last_review
         FROM cards c
         LEFT JOIN all_srs s ON s.card_id = c.id
        WHERE c.id IN (${DEDUP_INNER})
        ORDER BY c.created_at DESC
        LIMIT ?`,
      [limit]
    );
    return rows.map(normalizeAllSrsRow);
  }
  return db.getAllAsync(
    'SELECT * FROM cards WHERE deck_id = ? ORDER BY created_at DESC LIMIT ?',
    [deckId, limit]
  );
}

export async function getReviewQueue(deckId, limit = 50) {
  const db = await getDb();
  const now = Date.now();

  if (deckId === ALL_DECK_ID) {
    const due = await db.getAllAsync(
      `SELECT c.*, s.due AS s_due, s.stability, s.difficulty, s.elapsed_days,
              s.scheduled_days, s.reps, s.lapses, s.state, s.last_review
         FROM cards c
         JOIN all_srs s ON s.card_id = c.id
        WHERE c.id IN (${DEDUP_INNER})
          AND s.state != 0 AND s.due <= ?
        ORDER BY s.due ASC
        LIMIT ?`,
      [now, limit]
    );
    const remaining = Math.max(0, limit - due.length);
    if (remaining === 0) return due.map(normalizeAllSrsRow);
    const fresh = await db.getAllAsync(
      `SELECT c.*, s.due AS s_due, s.stability, s.difficulty, s.elapsed_days,
              s.scheduled_days, s.reps, s.lapses, s.state, s.last_review
         FROM cards c
         LEFT JOIN all_srs s ON s.card_id = c.id
        WHERE c.id IN (${DEDUP_INNER})
          AND (s.state IS NULL OR s.state = 0)
        ORDER BY c.created_at ASC
        LIMIT ?`,
      [remaining]
    );
    return [...due.map(normalizeAllSrsRow), ...fresh.map(normalizeAllSrsRow)];
  }

  const due = await db.getAllAsync(
    `SELECT * FROM cards
      WHERE deck_id = ? AND state != 0 AND due <= ?
      ORDER BY due ASC
      LIMIT ?`,
    [deckId, now, limit]
  );
  const remaining = Math.max(0, limit - due.length);
  if (remaining === 0) return due;
  const fresh = await db.getAllAsync(
    `SELECT * FROM cards
      WHERE deck_id = ? AND state = 0
      ORDER BY created_at ASC
      LIMIT ?`,
    [deckId, remaining]
  );
  return [...due, ...fresh];
}

export async function getPracticeQueue(deckId, limit = 100) {
  const db = await getDb();
  if (deckId === ALL_DECK_ID) {
    const rows = await db.getAllAsync(
      `SELECT c.*, s.due AS s_due, s.stability, s.difficulty, s.elapsed_days,
              s.scheduled_days, s.reps, s.lapses, s.state, s.last_review
         FROM cards c
         LEFT JOIN all_srs s ON s.card_id = c.id
        WHERE c.id IN (${DEDUP_INNER})
        ORDER BY c.created_at ASC
        LIMIT ?`,
      [limit]
    );
    return rows.map(normalizeAllSrsRow);
  }
  return db.getAllAsync(
    'SELECT * FROM cards WHERE deck_id = ? ORDER BY created_at ASC LIMIT ?',
    [deckId, limit]
  );
}

export async function reviewCard(cardId, rating, durationMs = null, deckId = null) {
  const db = await getDb();
  const now = Date.now();

  if (deckId === ALL_DECK_ID) {
    const card = await db.getFirstAsync('SELECT * FROM cards WHERE id = ?', [cardId]);
    if (!card) throw new Error('Карточка не найдена');
    const srsRow = await db.getFirstAsync('SELECT * FROM all_srs WHERE card_id = ?', [cardId]);
    const current = srsRow || {
      due: now, stability: 0, difficulty: 0, elapsed_days: 0,
      scheduled_days: 0, reps: 0, lapses: 0, state: State.New, last_review: null,
    };
    const { card: next, review } = schedule(current, rating, now);
    await db.withTransactionAsync(async () => {
      if (srsRow) {
        await db.runAsync(
          `UPDATE all_srs SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?,
                  scheduled_days = ?, reps = ?, lapses = ?, state = ?, last_review = ?
            WHERE card_id = ?`,
          [next.due, next.stability, next.difficulty, next.elapsed_days,
           next.scheduled_days, next.reps, next.lapses, next.state, next.last_review, cardId]
        );
      } else {
        await db.runAsync(
          `INSERT INTO all_srs (card_id, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [cardId, next.due, next.stability, next.difficulty, next.elapsed_days,
           next.scheduled_days, next.reps, next.lapses, next.state, next.last_review]
        );
      }
      await db.runAsync(
        `INSERT INTO reviews (id, card_id, rating, reviewed_at, duration_ms)
         VALUES (?, ?, ?, ?, ?)`,
        [uid('r_'), cardId, review.rating, review.reviewed_at, durationMs]
      );
    });
    return next;
  }

  // Обычная колода — старое поведение
  const card = await db.getFirstAsync('SELECT * FROM cards WHERE id = ?', [cardId]);
  if (!card) throw new Error('Карточка не найдена');
  const { card: next, review } = schedule(card, rating, now);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE cards
          SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?,
              scheduled_days = ?, reps = ?, lapses = ?, state = ?,
              last_review = ?, updated_at = ?
        WHERE id = ?`,
      [
        next.due, next.stability, next.difficulty, next.elapsed_days,
        next.scheduled_days, next.reps, next.lapses, next.state,
        next.last_review, now, cardId,
      ]
    );
    await db.runAsync(
      `INSERT INTO reviews (id, card_id, rating, reviewed_at, duration_ms)
       VALUES (?, ?, ?, ?, ?)`,
      [uid('r_'), cardId, review.rating, review.reviewed_at, durationMs]
    );
    await db.runAsync(
      'UPDATE decks SET updated_at = ? WHERE id = ?',
      [now, card.deck_id]
    );
  });
  return next;
}

export async function getDecksForEntry(source, entryId) {
  if (!source || !entryId) return new Set();
  const db = await getDb();
  const rows = await db.getAllAsync(
    'SELECT DISTINCT deck_id FROM cards WHERE source = ? AND entry_id = ?',
    [source, String(entryId)]
  );
  return new Set(rows.map(r => r.deck_id));
}

export async function enrichCardsPitch(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return cards;
  const needs = cards.filter(c => c.source && c.entry_id && !c.pitch);
  if (needs.length === 0) return cards;

  const db = await getDb();
  const byId = new Map();

  let dictDb = null;
  if (needs.some(c => c.source === 'dict')) {
    try {
      const { getDictDb } = await import('../dict');
      dictDb = await getDictDb();
    } catch {}
  }

  for (const c of needs) {
    try {
      if (c.source === 'dict' && dictDb) {
        const row = await dictDb.getFirstAsync(
          'SELECT pitch FROM dict_entries WHERE id = ?',
          [c.entry_id]
        );
        if (row?.pitch) byId.set(c.id, row.pitch);
      } else if (c.source === 'user') {
        const row = await db.getFirstAsync(
          'SELECT pitch FROM user_words WHERE id = ?',
          [c.entry_id]
        );
        if (row?.pitch) byId.set(c.id, row.pitch);
      }
    } catch {}
  }

  if (byId.size === 0) return cards;

  await db.withTransactionAsync(async () => {
    for (const [id, pitch] of byId.entries()) {
      await db.runAsync(
        "UPDATE cards SET pitch = ? WHERE id = ? AND (pitch IS NULL OR pitch = '')",
        [pitch, id]
      );
    }
  });

  return cards.map(c => byId.has(c.id) ? { ...c, pitch: byId.get(c.id) } : c);
}

export async function exportDeck(deckId) {
  if (deckId === ALL_DECK_ID) throw new Error('Нельзя экспортировать царь-колоду');
  const db = await getDb();
  const deck = await db.getFirstAsync('SELECT * FROM decks WHERE id = ?', [deckId]);
  if (!deck) throw new Error('Колода не найдена');
  const cards = await db.getAllAsync(
    'SELECT front, back, reading, kanji, katakana, notes, pitch, source, entry_id, card_type FROM cards WHERE deck_id = ?',
    [deckId]
  );
  return { version: 4, name: deck.name, description: deck.description, cards };
}

export async function importDeck(data) {
  if (!data || !Array.isArray(data.cards)) throw new Error('Неверный формат файла');
  const deckId = await createDeck({ name: data.name || 'Импорт', description: data.description || null });
  const db = await getDb();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const c of data.cards) {
      const f = String(c.front || '').trim();
      const b = String(c.back || '').trim();
      if (!f || !b) continue;
      await db.runAsync(
        `INSERT INTO cards
          (id, deck_id, front, back, reading, kanji, katakana, notes, pitch,
           due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
           state, last_review, created_at, source, entry_id, updated_at, card_type)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, NULL, ?, ?, ?, ?, ?)`,
        [
          uid('c_'), deckId, f, b,
          c.reading || null,
          c.kanji || null,
          c.katakana || null,
          c.notes || null,
          c.pitch || null,
          now, now,
          c.source || null, c.entry_id ? String(c.entry_id) : null, now,
          c.card_type || 'word',
        ]
      );
    }
  });
  return deckId;
}

/**
 * Записывает ответ и возвращает всё нужное для отката.
 * Для ALL_DECK_ID — SRS в all_srs.
 */
export async function reviewCardWithUndo(cardId, rating, durationMs = null, deckId = null) {
  const db = await getDb();
  const now = Date.now();

  if (deckId === ALL_DECK_ID) {
    const card = await db.getFirstAsync('SELECT * FROM cards WHERE id = ?', [cardId]);
    if (!card) throw new Error('Карточка не найдена');
    const srsRow = await db.getFirstAsync('SELECT * FROM all_srs WHERE card_id = ?', [cardId]);
    const current = srsRow || {
      due: now, stability: 0, difficulty: 0, elapsed_days: 0,
      scheduled_days: 0, reps: 0, lapses: 0, state: State.New, last_review: null,
    };
    const { card: next, review } = schedule(current, rating, now);
    const previous = {
      due: current.due, stability: current.stability, difficulty: current.difficulty,
      elapsed_days: current.elapsed_days, scheduled_days: current.scheduled_days,
      reps: current.reps, lapses: current.lapses, state: current.state,
      last_review: current.last_review,
      existedBefore: !!srsRow,
    };
    const reviewId = uid('r_');
    await db.withTransactionAsync(async () => {
      if (srsRow) {
        await db.runAsync(
          `UPDATE all_srs SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?,
                  scheduled_days = ?, reps = ?, lapses = ?, state = ?, last_review = ?
            WHERE card_id = ?`,
          [next.due, next.stability, next.difficulty, next.elapsed_days,
           next.scheduled_days, next.reps, next.lapses, next.state, next.last_review, cardId]
        );
      } else {
        await db.runAsync(
          `INSERT INTO all_srs (card_id, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, state, last_review)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [cardId, next.due, next.stability, next.difficulty, next.elapsed_days,
           next.scheduled_days, next.reps, next.lapses, next.state, next.last_review]
        );
      }
      await db.runAsync(
        `INSERT INTO reviews (id, card_id, rating, reviewed_at, duration_ms)
         VALUES (?, ?, ?, ?, ?)`,
        [reviewId, cardId, review.rating, review.reviewed_at, durationMs]
      );
    });
    return { next, review, previous, reviewId };
  }

  const card = await db.getFirstAsync('SELECT * FROM cards WHERE id = ?', [cardId]);
  if (!card) throw new Error('Карточка не найдена');
  const { card: next, review } = schedule(card, rating, now);
  const previous = {
    due: card.due, stability: card.stability, difficulty: card.difficulty,
    elapsed_days: card.elapsed_days, scheduled_days: card.scheduled_days,
    reps: card.reps, lapses: card.lapses, state: card.state,
    last_review: card.last_review,
    existedBefore: true,
  };
  const reviewId = uid('r_');
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE cards
          SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?,
              scheduled_days = ?, reps = ?, lapses = ?, state = ?,
              last_review = ?, updated_at = ?
        WHERE id = ?`,
      [next.due, next.stability, next.difficulty, next.elapsed_days,
       next.scheduled_days, next.reps, next.lapses, next.state,
       next.last_review, now, cardId]
    );
    await db.runAsync(
      `INSERT INTO reviews (id, card_id, rating, reviewed_at, duration_ms)
       VALUES (?, ?, ?, ?, ?)`,
      [reviewId, cardId, review.rating, review.reviewed_at, durationMs]
    );
    await db.runAsync(
      'UPDATE decks SET updated_at = ? WHERE id = ?',
      [now, card.deck_id]
    );
  });
  return { next, review, previous, reviewId };
}

export async function undoReview(cardId, previous, reviewId, deckId = null) {
  if (!previous || !reviewId) throw new Error('Неверные данные для отката');
  const db = await getDb();

  if (deckId === ALL_DECK_ID) {
    await db.withTransactionAsync(async () => {
      if (previous.existedBefore === false) {
        await db.runAsync('DELETE FROM all_srs WHERE card_id = ?', [cardId]);
      } else {
        await db.runAsync(
          `UPDATE all_srs SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?,
                  scheduled_days = ?, reps = ?, lapses = ?, state = ?, last_review = ?
            WHERE card_id = ?`,
          [previous.due, previous.stability, previous.difficulty, previous.elapsed_days,
           previous.scheduled_days, previous.reps, previous.lapses, previous.state,
           previous.last_review, cardId]
        );
      }
      await db.runAsync('DELETE FROM reviews WHERE id = ?', [reviewId]);
    });
    return;
  }

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE cards
          SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?,
              scheduled_days = ?, reps = ?, lapses = ?, state = ?,
              last_review = ?
        WHERE id = ?`,
      [previous.due, previous.stability, previous.difficulty, previous.elapsed_days,
       previous.scheduled_days, previous.reps, previous.lapses, previous.state,
       previous.last_review, cardId]
    );
    await db.runAsync('DELETE FROM reviews WHERE id = ?', [reviewId]);
  });
}

export { Rating, State };