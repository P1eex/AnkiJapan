// src/stats/index.js
import { getDb } from '../db';
import { notifyTrigger } from '../achievements/trigger';

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

const TRIGGER_EVENTS = new Set([
  'char_learned',
  'voice_switch',
  'theme_switch',
]);

// ============================================================
// Утилита: локальная дата 'YYYY-MM-DD' из timestamp в мс
// ============================================================
function localDayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- Сессии ----------
export async function startSession(kind, meta = {}) {
  try {
    const db = await getDb();
    const id = uid();
    await db.runAsync(
      'INSERT INTO sessions (id, kind, started_at, meta) VALUES (?, ?, ?, ?)',
      [id, kind, Date.now(), JSON.stringify(meta || {})]
    );
    return id;
  } catch { return null; }
}

export async function finishSession(sessionId, summary = {}) {
  if (!sessionId) return;
  try {
    const db = await getDb();
    const {
      total = 0, good = 0, excellent = 0, close = 0, bad = 0, errors = 0, meta,
    } = summary;

    let mergedMeta = null;
    const current = await db.getFirstAsync(
      'SELECT meta FROM sessions WHERE id = ?',
      [sessionId]
    );
    if (current?.meta || meta) {
      let base = {};
      try { base = JSON.parse(current?.meta || '{}'); } catch {}
      mergedMeta = JSON.stringify({ ...base, ...(meta || {}) });
    }

    await db.runAsync(
      `UPDATE sessions
         SET finished_at = ?, total = ?, good = ?, excellent = ?, close = ?, bad = ?, errors = ?, meta = ?
       WHERE id = ?`,
      [Date.now(), total, good, excellent, close, bad, errors, mergedMeta, sessionId]
    );
    notifyTrigger();
  } catch {}
}

// ---------- Попытки ----------
export async function recordAttempt({
  sessionId, kanaId, kanaChar, kind, result, durationMs, recognized,
}) {
  try {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO attempts
        (id, session_id, kana_id, kana_char, kind, result, duration_ms, recognized, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uid(),
        sessionId || null,
        kanaId || null,
        kanaChar || null,
        kind,
        result || null,
        Number.isFinite(durationMs) ? Math.round(durationMs) : null,
        recognized || null,
        Date.now(),
      ]
    );
  } catch {}
}

// ---------- События ----------
export async function recordEvent(type, payload = {}) {
  try {
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO events (type, payload, created_at) VALUES (?, ?, ?)',
      [type, JSON.stringify(payload || {}), Date.now()]
    );
    if (TRIGGER_EVENTS.has(type)) notifyTrigger();
  } catch {}
}

// ---------- Overview ----------
export async function getOverview() {
  const db = await getDb();

  const writing = await db.getFirstAsync(
    `SELECT COUNT(*) AS count,
            SUM(excellent) AS excellent,
            SUM(close) AS close,
            SUM(bad) AS bad,
            MAX(started_at) AS last
       FROM sessions
      WHERE kind = 'writing-quiz' AND finished_at IS NOT NULL`
  );
  const reading = await db.getFirstAsync(
    `SELECT COUNT(*) AS count, SUM(good) AS good, SUM(total) AS total, MAX(started_at) AS last
       FROM sessions
      WHERE kind = 'reading-quiz' AND finished_at IS NOT NULL`
  );
  const practice = await db.getFirstAsync(
    `SELECT COUNT(*) AS count, MAX(started_at) AS last
       FROM sessions
      WHERE kind = 'practice' AND finished_at IS NOT NULL`
  );

  const kanaTotal = await db.getFirstAsync('SELECT COUNT(*) AS c FROM kana');
  const kanaLearned = await db.getFirstAsync('SELECT COUNT(*) AS c FROM kana WHERE learned = 1');
  const kanaByType = await db.getAllAsync(
    `SELECT type, COUNT(*) AS total, SUM(learned) AS learned FROM kana GROUP BY type`
  );

  const sessionsTotal = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM sessions WHERE finished_at IS NOT NULL`
  );

  const streak = await computeStreak(db);

  return {
    writing: {
      count: writing?.count || 0,
      excellent: writing?.excellent || 0,
      close: writing?.close || 0,
      bad: writing?.bad || 0,
      last: writing?.last || null,
    },
    reading: {
      count: reading?.count || 0,
      good: reading?.good || 0,
      total: reading?.total || 0,
      last: reading?.last || null,
    },
    practice: { count: practice?.count || 0, last: practice?.last || null },
    kana: {
      total: kanaTotal?.c || 0,
      learned: kanaLearned?.c || 0,
      byType: kanaByType || [],
    },
    sessionsTotal: sessionsTotal?.c || 0,
    streak,
  };
}

// ============================================================
// Streak — считаем в JS, в часовом поясе устройства
// (Раньше был date(..., 'localtime') и streak на границе суток ломался)
// ============================================================
async function computeStreak(db) {
  const rows = await db.getAllAsync(
    'SELECT started_at FROM sessions WHERE started_at IS NOT NULL'
  );
  if (rows.length === 0) return 0;

  const days = new Set(rows.map(r => localDayKey(r.started_at)));

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);

  // Если сегодня ещё не занимались — начинаем со вчера
  if (!days.has(localDayKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(localDayKey(cursor.getTime()))) return 0;
  }

  let streak = 0;
  for (let i = 0; i < 400; i++) {
    if (!days.has(localDayKey(cursor.getTime()))) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function getRecentSessions(limit = 20) {
  const db = await getDb();
  return db.getAllAsync(
    `SELECT id, kind, started_at, finished_at, total, good, excellent, close, bad, errors, meta
       FROM sessions
      WHERE finished_at IS NOT NULL
        AND kind IN ('writing-quiz', 'reading-quiz', 'practice', 'deck-quiz', 'deck-review')
      ORDER BY started_at DESC
      LIMIT ?`,
    [limit]
  );
}

// ---------- Письмо по символам ----------
export async function getPerCharWritingStats() {
  const db = await getDb();
  return db.getAllAsync(
    `SELECT k.char AS kana_char,
            k.romaji AS romaji,
            k.russian AS russian,
            k.type AS type,
            COUNT(a.id) AS attempts,
            COALESCE(SUM(CASE WHEN a.result = 'excellent' THEN 1 ELSE 0 END), 0) AS excellent,
            COALESCE(SUM(CASE WHEN a.result = 'close'     THEN 1 ELSE 0 END), 0) AS close,
            COALESCE(SUM(CASE WHEN a.result = 'bad'       THEN 1 ELSE 0 END), 0) AS bad,
            COALESCE(SUM(CASE WHEN a.result = 'error'     THEN 1 ELSE 0 END), 0) AS errors,
            COALESCE(SUM(CASE WHEN s.kind = 'writing-quiz' THEN 1 ELSE 0 END), 0) AS quiz_attempts,
            COALESCE(SUM(CASE WHEN s.kind = 'practice'     THEN 1 ELSE 0 END), 0) AS practice_attempts
       FROM kana k
       LEFT JOIN attempts a ON a.kana_char = k.char AND a.kind = 'writing'
       LEFT JOIN sessions s ON s.id = a.session_id
      GROUP BY k.char
      ORDER BY (COALESCE(SUM(CASE WHEN a.result = 'bad' THEN 1 ELSE 0 END), 0) * 2
                + COALESCE(SUM(CASE WHEN a.result = 'close' THEN 1 ELSE 0 END), 0)) DESC,
               COUNT(a.id) DESC,
               k.rowid ASC`
  );
}

// ---------- Тесты ----------
export async function getQuizStats() {
  const db = await getDb();
  const reading = await db.getFirstAsync(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(total), 0) AS total_questions,
            COALESCE(SUM(good), 0) AS total_good,
            MAX(CASE WHEN total > 0 THEN 100.0 * good / total END) AS best_pct,
            MIN(CASE WHEN total > 0 THEN 100.0 * good / total END) AS worst_pct,
            MAX(started_at) AS last
       FROM sessions WHERE kind = 'reading-quiz' AND finished_at IS NOT NULL`
  );
  const writing = await db.getFirstAsync(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(total), 0) AS total_questions,
            COALESCE(SUM(good), 0) AS total_good,
            COALESCE(SUM(excellent), 0) AS total_excellent,
            COALESCE(SUM(close), 0) AS total_close,
            COALESCE(SUM(bad), 0) AS total_bad,
            COALESCE(SUM(errors), 0) AS total_errors,
            MAX(CASE WHEN total > 0 THEN 100.0 * good / total END) AS best_pct,
            MIN(CASE WHEN total > 0 THEN 100.0 * good / total END) AS worst_pct,
            MAX(started_at) AS last
       FROM sessions WHERE kind = 'writing-quiz' AND finished_at IS NOT NULL`
  );
  const deckQuiz = await db.getFirstAsync(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(total), 0) AS total_questions,
            COALESCE(SUM(good), 0) AS total_good,
            MAX(CASE WHEN total > 0 THEN 100.0 * good / total END) AS best_pct,
            MIN(CASE WHEN total > 0 THEN 100.0 * good / total END) AS worst_pct,
            MAX(started_at) AS last
       FROM sessions WHERE kind = 'deck-quiz' AND finished_at IS NOT NULL`
  );
  return { reading, writing, deckQuiz };
}

// ---------- Колоды и SRS ----------
export async function getDeckSrsOverview() {
  const db = await getDb();
  const now = Date.now();
  const deckCount = await db.getFirstAsync('SELECT COUNT(*) AS c FROM decks');
  const cards = await db.getFirstAsync(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN state = 0 THEN 1 ELSE 0 END), 0) AS new,
            COALESCE(SUM(CASE WHEN state != 0 AND due <= ? THEN 1 ELSE 0 END), 0) AS due,
            COALESCE(SUM(CASE WHEN state IN (1, 3) THEN 1 ELSE 0 END), 0) AS learning,
            COALESCE(SUM(CASE WHEN state = 2 THEN 1 ELSE 0 END), 0) AS review,
            COALESCE(AVG(CASE WHEN stability > 0 THEN stability END), 0) AS avg_stability
       FROM cards`,
    [now]
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const reviews = await db.getFirstAsync(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN reviewed_at >= ? THEN 1 ELSE 0 END), 0) AS today
       FROM reviews`,
    [today.getTime()]
  );

  const ratingDist = await db.getAllAsync(
    `SELECT rating, COUNT(*) AS c FROM reviews GROUP BY rating ORDER BY rating`
  );
  const retention = await db.getFirstAsync(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN rating != 1 THEN 1 ELSE 0 END), 0) AS good
       FROM reviews`
  );

  return {
    decks: deckCount?.c || 0,
    cards: cards || { total: 0, new: 0, due: 0, learning: 0, review: 0, avg_stability: 0 },
    reviews: reviews || { total: 0, today: 0 },
    ratingDist: ratingDist || [],
    retention: retention || { total: 0, good: 0 },
  };
}

// ============================================================
// Trend — считаем в JS, чтобы совпадало с heatmap и streak
// ============================================================
export async function getReviewsTrend(days = 30) {
  const db = await getDb();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const rows = await db.getAllAsync(
    'SELECT reviewed_at, rating FROM reviews WHERE reviewed_at >= ?',
    [start.getTime()]
  );
  const byDay = new Map();
  for (const r of rows) {
    const k = localDayKey(r.reviewed_at);
    const cur = byDay.get(k) || { c: 0, good: 0 };
    cur.c += 1;
    if (r.rating !== 1) cur.good += 1;
    byDay.set(k, cur);
  }
  return Array.from(byDay.entries())
    .map(([d, v]) => ({ d, c: v.c, good: v.good }))
    .sort((a, b) => a.d.localeCompare(b.d));
}

// ---------- Словарь ----------
export async function getUserDictStats() {
  const db = await getDb();
  const userWords = await db.getFirstAsync('SELECT COUNT(*) AS c FROM user_words');
  const kanaRows = await db.getFirstAsync('SELECT COUNT(*) AS c FROM kana WHERE learned = 1');
  return {
    userWords: userWords?.c || 0,
    kanaLearned: kanaRows?.c || 0,
  };
}

// ---------- Скрытая аналитика ----------
export async function getHiddenAnalytics() {
  const db = await getDb();

  const events = await db.getAllAsync(
    `SELECT type, COUNT(*) AS c, MAX(created_at) AS last
       FROM events GROUP BY type ORDER BY c DESC`
  );

  const counts = await db.getFirstAsync(
    `SELECT
       (SELECT COUNT(*) FROM sessions) AS sessions,
       (SELECT COUNT(*) FROM attempts) AS attempts,
       (SELECT COUNT(*) FROM events)   AS events,
       (SELECT COUNT(*) FROM cards)    AS cards,
       (SELECT COUNT(*) FROM reviews)  AS reviews,
       (SELECT COUNT(*) FROM decks)    AS decks,
       (SELECT COUNT(*) FROM user_words) AS user_words`
  );

  const sessionDurations = await db.getAllAsync(
    `SELECT kind, COUNT(*) AS count,
            AVG(finished_at - started_at) AS avg_ms,
            MIN(finished_at - started_at) AS min_ms,
            MAX(finished_at - started_at) AS max_ms
       FROM sessions
      WHERE finished_at IS NOT NULL AND started_at IS NOT NULL
      GROUP BY kind`
  );

  const attemptDurations = await db.getAllAsync(
    `SELECT kind, COUNT(*) AS count,
            AVG(duration_ms) AS avg_ms,
            MIN(duration_ms) AS min_ms,
            MAX(duration_ms) AS max_ms
       FROM attempts WHERE duration_ms IS NOT NULL GROUP BY kind`
  );

  const mlKitErrors = await db.getAllAsync(
    `SELECT kana_char, recognized, COUNT(*) AS c
       FROM attempts
      WHERE kind = 'writing' AND result = 'bad' AND recognized IS NOT NULL
      GROUP BY kana_char, recognized
      ORDER BY c DESC LIMIT 30`
  );

  const worstWriting = await db.getAllAsync(
    `SELECT kana_char, COUNT(*) AS attempts,
            SUM(CASE WHEN result = 'bad' THEN 1 ELSE 0 END) AS bad,
            SUM(CASE WHEN result = 'close' THEN 1 ELSE 0 END) AS close,
            SUM(CASE WHEN result = 'excellent' THEN 1 ELSE 0 END) AS excellent
       FROM attempts
      WHERE kind = 'writing' AND kana_char IS NOT NULL
      GROUP BY kana_char
      HAVING attempts > 0
      ORDER BY bad DESC, close DESC
      LIMIT 15`
  );

  const srsRetention = await db.getAllAsync(
    `SELECT CASE
         WHEN c.stability < 1 THEN '<1d'
         WHEN c.stability < 7 THEN '1-7d'
         WHEN c.stability < 30 THEN '7-30d'
         WHEN c.stability < 90 THEN '30-90d'
         ELSE '90d+'
       END AS bucket,
       COUNT(r.id) AS reviews,
       SUM(CASE WHEN r.rating != 1 THEN 1 ELSE 0 END) AS good
       FROM cards c JOIN reviews r ON r.card_id = c.id
      WHERE c.stability > 0
      GROUP BY bucket`
  );

  const hourly = await db.getAllAsync(
    `SELECT CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) AS hour,
            COUNT(*) AS c
       FROM sessions WHERE started_at IS NOT NULL
      GROUP BY hour ORDER BY hour`
  );

  const deckRetention = await db.getAllAsync(
    `SELECT d.id, d.name,
            COUNT(DISTINCT c.id) AS cards,
            COUNT(r.id) AS reviews,
            SUM(CASE WHEN r.rating != 1 THEN 1 ELSE 0 END) AS good
       FROM decks d
       LEFT JOIN cards c ON c.deck_id = d.id
       LEFT JOIN reviews r ON r.card_id = c.id
      GROUP BY d.id
      ORDER BY reviews DESC LIMIT 20`
  );

  const pageCount = await db.getFirstAsync('PRAGMA page_count');
  const pageSize = await db.getFirstAsync('PRAGMA page_size');
  const dbSize = (pageCount?.page_count || 0) * (pageSize?.page_size || 0);

  return {
    counts: counts || {},
    events,
    sessionDurations,
    attemptDurations,
    mlKitErrors,
    worstWriting,
    srsRetention,
    hourly,
    deckRetention,
    dbSize,
  };
}

// ============================================================
// Heatmap — считаем в JS (чтобы совпадало со streak по поясу)
// ============================================================
export async function getActivityHeatmap(days = 365) {
  const db = await getDb();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const rows = await db.getAllAsync(
    'SELECT started_at FROM sessions WHERE started_at >= ?',
    [start.getTime()]
  );
  const byDay = new Map();
  for (const r of rows) {
    const k = localDayKey(r.started_at);
    byDay.set(k, (byDay.get(k) || 0) + 1);
  }
  return Array.from(byDay.entries())
    .map(([d, c]) => ({ d, c }))
    .sort((a, b) => a.d.localeCompare(b.d));
}