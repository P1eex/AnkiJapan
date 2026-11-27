// src/achievements/index.js
// Определения достижений + проверка прогресса + запись в БД.

import { getDb } from '../db';

export const CATEGORY_LABEL = {
  kana: 'Кана',
  writing: 'Письмо',
  reading: 'Чтение',
  srs: 'Колоды и SRS',
  dictionary: 'Словарь',
  streak: 'Серия дней',
  special: 'Особые',
};

export const TIER_INFO = {
  bronze:   { label: 'Бронза',  color: '#cd7f32', icon: 'shield-outline' },
  silver:   { label: 'Серебро', color: '#9e9e9e', icon: 'shield-half-full' },
  gold:     { label: 'Золото',  color: '#ffb300', icon: 'shield-star' },
  platinum: { label: 'Платина', color: '#7c4dff', icon: 'shield-crown' },
};

/**
 * Все достижения. metric — ключ из collectMetrics(), target — целевое значение.
 */
export const ACHIEVEMENTS = [
  // ===== Кана =====
  { id: 'kana_first',    title: 'Первый шаг',       description: 'Изучи первый знак каны',       icon: 'foot-print',                category: 'kana', tier: 'bronze',   metric: 'kanaLearned',   target: 1 },
  { id: 'kana_10',       title: 'Азбука растёт',    description: '10 знаков каны',               icon: 'numeric-10-circle-outline', category: 'kana', tier: 'bronze',   metric: 'kanaLearned',   target: 10 },
  { id: 'kana_25',       title: 'Четверть пути',    description: '25 знаков каны',               icon: 'circle-slice-2',            category: 'kana', tier: 'bronze',   metric: 'kanaLearned',   target: 25 },
  { id: 'kana_46',       title: 'Половина пути',    description: '46 знаков каны',               icon: 'circle-slice-4',            category: 'kana', tier: 'silver',   metric: 'kanaLearned',   target: 46 },
  { id: 'kana_92',       title: 'Мастер азбуки',    description: 'Все 92 знака каны',            icon: 'check-decagram',            category: 'kana', tier: 'platinum', metric: 'kanaLearned',   target: 92 },
  { id: 'hiragana_full', title: 'Хирагана-мастер',  description: 'Выучи все хираганы',           icon: 'alpha-h-box-outline',       category: 'kana', tier: 'gold',     metric: 'hiraganaFull',  target: 1 },
  { id: 'katakana_full', title: 'Катакана-мастер',  description: 'Выучи все катаканы',           icon: 'alpha-k-box-outline',       category: 'kana', tier: 'gold',     metric: 'katakanaFull',  target: 1 },

  // ===== Письмо =====
  { id: 'write_first',   title: 'Первая линия',     description: 'Первая тренировка написания',  icon: 'pencil',                    category: 'writing', tier: 'bronze', metric: 'sessionPractice', target: 1 },
  { id: 'write_10',      title: 'Писатель',         description: '10 тренировок написания',      icon: 'pencil-plus',               category: 'writing', tier: 'bronze', metric: 'sessionPractice', target: 10 },
  { id: 'write_50',      title: 'Каллиграф',        description: '50 тренировок написания',      icon: 'fountain-pen-tip',          category: 'writing', tier: 'silver', metric: 'sessionPractice', target: 50 },
  { id: 'write_100',     title: 'Мастер кисти',     description: '100 тренировок написания',     icon: 'brush',                     category: 'writing', tier: 'gold',   metric: 'sessionPractice', target: 100 },
  { id: 'excellent_10',  title: 'Точная рука',      description: '10 отличных штрихов',          icon: 'star-outline',              category: 'writing', tier: 'bronze', metric: 'writingExcellent', target: 10 },
  { id: 'excellent_50',  title: 'Отличник',         description: '50 отличных штрихов',          icon: 'star-circle',               category: 'writing', tier: 'silver', metric: 'writingExcellent', target: 50 },
  { id: 'excellent_100', title: 'Художник',         description: '100 отличных штрихов',         icon: 'star-four-points',          category: 'writing', tier: 'gold',   metric: 'writingExcellent', target: 100 },

  // ===== Чтение =====
  { id: 'read_first',       title: 'Первый тест',    description: 'Первый тест чтения',         icon: 'book-open-page-variant',    category: 'reading', tier: 'bronze', metric: 'sessionReading', target: 1 },
  { id: 'read_10',          title: 'Читатель',       description: '10 тестов чтения',           icon: 'book-open-variant',         category: 'reading', tier: 'bronze', metric: 'sessionReading', target: 10 },
  { id: 'read_25',          title: 'Знаток',         description: '25 тестов чтения',           icon: 'book-education',            category: 'reading', tier: 'silver', metric: 'sessionReading', target: 25 },
  { id: 'read_correct_50',  title: 'Полсотни',       description: '50 правильных ответов',      icon: 'check-circle-outline',      category: 'reading', tier: 'bronze', metric: 'readingCorrect', target: 50 },
  { id: 'read_correct_200', title: 'Двести',         description: '200 правильных ответов',     icon: 'check-all',                 category: 'reading', tier: 'silver', metric: 'readingCorrect', target: 200 },
  { id: 'read_perfect',     title: 'Безупречно',     description: 'Тест чтения на 100%',        icon: 'trophy-outline',            category: 'reading', tier: 'silver', metric: 'perfectReadingQuiz', target: 1 },

  // ===== Колоды и SRS =====
  { id: 'deck_first',        title: 'Основание',      description: 'Создай первую колоду',        icon: 'cards-outline',             category: 'srs', tier: 'bronze', metric: 'decksCount', target: 1 },
  { id: 'deck_5',            title: 'Коллекционер',   description: '5 колод',                     icon: 'cards',                     category: 'srs', tier: 'bronze', metric: 'decksCount', target: 5 },
  { id: 'deck_100_cards',    title: 'Большая колода', description: '100 карточек в одной колоде', icon: 'cards-playing-outline',     category: 'srs', tier: 'silver', metric: 'maxCardsInDeck', target: 100 },
  { id: 'review_first',      title: 'Первый повтор',  description: 'Первое повторение',           icon: 'repeat',                    category: 'srs', tier: 'bronze', metric: 'reviewsTotal', target: 1 },
  { id: 'review_50',         title: 'Привычка',       description: '50 повторений',               icon: 'repeat-variant',            category: 'srs', tier: 'bronze', metric: 'reviewsTotal', target: 50 },
  { id: 'review_500',        title: 'Мастер SRS',     description: '500 повторений',              icon: 'sync',                      category: 'srs', tier: 'silver', metric: 'reviewsTotal', target: 500 },
  { id: 'review_1000',       title: 'Тысячник',       description: '1000 повторений',             icon: 'sync-circle',               category: 'srs', tier: 'gold',   metric: 'reviewsTotal', target: 1000 },
  { id: 'deckquiz_first',    title: 'Первая проверка', description: 'Первый тест колоды',         icon: 'clipboard-check-outline',   category: 'srs', tier: 'bronze', metric: 'sessionDeckQuiz', target: 1 },
  { id: 'deckquiz_10',       title: 'Знаток колоды',  description: '10 тестов колоды',            icon: 'clipboard-check',           category: 'srs', tier: 'silver', metric: 'sessionDeckQuiz', target: 10 },
  { id: 'deckquiz_perfect',  title: 'Безупречно',     description: '100% в тесте колоды',         icon: 'clipboard-check-multiple-outline', category: 'srs', tier: 'silver', metric: 'perfectDeckQuiz', target: 1 },

  // ===== Словарь =====
  { id: 'userword_first', title: 'Своё слово',       description: 'Первое своё слово в словаре', icon: 'pencil-box',                category: 'dictionary', tier: 'bronze', metric: 'userWordsCount', target: 1 },
  { id: 'userword_10',    title: 'Коллекционер',     description: '10 своих слов',               icon: 'notebook-outline',          category: 'dictionary', tier: 'bronze', metric: 'userWordsCount', target: 10 },
  { id: 'userword_50',    title: 'Лексикограф',      description: '50 своих слов',               icon: 'book-plus',                 category: 'dictionary', tier: 'silver', metric: 'userWordsCount', target: 50 },
  { id: 'userword_100',   title: 'Эрудит',           description: '100 своих слов',              icon: 'book-multiple',             category: 'dictionary', tier: 'gold',   metric: 'userWordsCount', target: 100 },

  // ===== Streak =====
  { id: 'streak_3',   title: 'Не сдавайся',      description: '3 дня подряд',        icon: 'fire',            category: 'streak', tier: 'bronze',   metric: 'streak', target: 3 },
  { id: 'streak_7',   title: 'Неделя силы',      description: '7 дней подряд',       icon: 'fire-circle',     category: 'streak', tier: 'silver',   metric: 'streak', target: 7 },
  { id: 'streak_14',  title: 'Две недели',       description: '14 дней подряд',      icon: 'fire-alert',      category: 'streak', tier: 'silver',   metric: 'streak', target: 14 },
  { id: 'streak_30',  title: 'Месяц дисциплины', description: '30 дней подряд',      icon: 'calendar-check',  category: 'streak', tier: 'gold',     metric: 'streak', target: 30 },
  { id: 'streak_100', title: 'Сто дней',         description: '100 дней подряд',     icon: 'calendar-star',   category: 'streak', tier: 'platinum', metric: 'streak', target: 100 },

  // ===== Особые =====
  { id: 'night_owl',      title: 'Сова',           description: 'Занятие после 22:00',        icon: 'weather-night',    category: 'special', tier: 'bronze', metric: 'nightSessions',    target: 1 },
  { id: 'early_bird',     title: 'Ранняя птица',   description: 'Занятие до 6:00',            icon: 'weather-sunset-up', category: 'special', tier: 'bronze', metric: 'morningSessions',  target: 1 },
  { id: 'marathon',       title: 'Марафонец',      description: 'Сессия дольше 30 минут',     icon: 'run-fast',         category: 'special', tier: 'silver', metric: 'longestSessionMs', target: 30 * 60 * 1000 },
  { id: 'voice_first',    title: 'Голос найден',   description: 'Используй озвучку',          icon: 'account-voice',    category: 'special', tier: 'bronze', metric: 'voiceUsed',        target: 1 },
  { id: 'theme_explorer', title: 'Эстет',          description: 'Смени тему оформления',      icon: 'palette',          category: 'special', tier: 'bronze', metric: 'themeSwitches',    target: 1 },
];

const ACHIEVEMENTS_BY_ID = new Map(ACHIEVEMENTS.map(a => [a.id, a]));

export function getAchievementById(id) {
  return ACHIEVEMENTS_BY_ID.get(id) || null;
}

// ---------- Сбор метрик ----------

async function computeStreak(db) {
  const rows = await db.getAllAsync(
    `SELECT DISTINCT date(started_at / 1000, 'unixepoch', 'localtime') AS d
       FROM sessions WHERE started_at IS NOT NULL
      ORDER BY d DESC LIMIT 400`
  );
  if (rows.length === 0) return 0;
  const set = new Set(rows.map(r => r.d));
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let cur = new Date(today);
  if (!set.has(fmt(cur))) cur.setDate(cur.getDate() - 1);
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    if (!set.has(fmt(cur))) break;
    streak++;
    cur.setDate(cur.getDate() - 1);
  }
  return streak;
}

async function collectMetrics() {
  const db = await getDb();

  const kanaLearned = await db.getFirstAsync('SELECT COUNT(*) AS c FROM kana WHERE learned = 1');
  const kanaTypes = await db.getAllAsync(
    `SELECT type, COUNT(*) AS total, SUM(learned) AS learned FROM kana GROUP BY type`
  );
  const hira = kanaTypes.find(t => t.type === 'hiragana');
  const kata = kanaTypes.find(t => t.type === 'katakana');

  const sessionCounts = await db.getAllAsync(
    `SELECT kind, COUNT(*) AS c FROM sessions WHERE finished_at IS NOT NULL GROUP BY kind`
  );
  const sessionsByKind = Object.fromEntries(sessionCounts.map(r => [r.kind, r.c]));

  const writingStats = await db.getFirstAsync(
    `SELECT COUNT(*) AS attempts,
            SUM(CASE WHEN result = 'excellent' THEN 1 ELSE 0 END) AS excellent,
            SUM(CASE WHEN result IN ('excellent', 'close') THEN 1 ELSE 0 END) AS good
       FROM attempts WHERE kind = 'writing'`
  );

  const readingStats = await db.getFirstAsync(
    `SELECT COUNT(*) AS attempts,
            SUM(CASE WHEN result = 'correct' THEN 1 ELSE 0 END) AS correct
       FROM attempts WHERE kind = 'reading'`
  );

  const reviewsTotal = await db.getFirstAsync('SELECT COUNT(*) AS c FROM reviews');

  const decksCount = await db.getFirstAsync('SELECT COUNT(*) AS c FROM decks');
  const cardsCount = await db.getFirstAsync('SELECT COUNT(*) AS c FROM cards');
  const maxCards = await db.getFirstAsync(
    'SELECT COALESCE(MAX(c), 0) AS m FROM (SELECT COUNT(*) AS c FROM cards GROUP BY deck_id)'
  );

  const userWords = await db.getFirstAsync('SELECT COUNT(*) AS c FROM user_words');

  const perfectReading = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM sessions
      WHERE kind = 'reading-quiz' AND finished_at IS NOT NULL AND total > 0 AND good = total`
  );
  const perfectDeckQuiz = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM sessions
      WHERE kind = 'deck-quiz' AND finished_at IS NOT NULL AND total > 0 AND good = total`
  );

  const longest = await db.getFirstAsync(
    'SELECT MAX(finished_at - started_at) AS ms FROM sessions WHERE finished_at IS NOT NULL'
  );

  const night = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM sessions
      WHERE started_at IS NOT NULL
        AND CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) >= 22`
  );
  const morning = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM sessions
      WHERE started_at IS NOT NULL
        AND CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) < 6`
  );

  const voiceUsed = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM events WHERE type = 'speak'`
  );
  const themeSwitched = await db.getFirstAsync(
    `SELECT COUNT(*) AS c FROM events WHERE type = 'theme_switch'`
  );

  const streak = await computeStreak(db);

  return {
    kanaLearned: kanaLearned?.c || 0,
    hiraganaFull: hira && hira.total > 0 && hira.learned === hira.total ? 1 : 0,
    katakanaFull: kata && kata.total > 0 && kata.learned === kata.total ? 1 : 0,
    sessionsTotal: Object.values(sessionsByKind).reduce((a, b) => a + b, 0),
    sessionReading: sessionsByKind['reading-quiz'] || 0,
    sessionWriting: sessionsByKind['writing-quiz'] || 0,
    sessionPractice: sessionsByKind['practice'] || 0,
    sessionDeckQuiz: sessionsByKind['deck-quiz'] || 0,
    sessionLesson: sessionsByKind['lesson-row'] || 0,
    writingAttempts: writingStats?.attempts || 0,
    writingExcellent: writingStats?.excellent || 0,
    writingGood: writingStats?.good || 0,
    readingCorrect: readingStats?.correct || 0,
    readingAttempts: readingStats?.attempts || 0,
    reviewsTotal: reviewsTotal?.c || 0,
    decksCount: decksCount?.c || 0,
    cardsCount: cardsCount?.c || 0,
    maxCardsInDeck: maxCards?.m || 0,
    userWordsCount: userWords?.c || 0,
    perfectReadingQuiz: (perfectReading?.c || 0) > 0 ? 1 : 0,
    perfectDeckQuiz: (perfectDeckQuiz?.c || 0) > 0 ? 1 : 0,
    longestSessionMs: longest?.ms || 0,
    nightSessions: night?.c || 0,
    morningSessions: morning?.c || 0,
    voiceUsed: (voiceUsed?.c || 0) > 0 ? 1 : 0,
    themeSwitches: (themeSwitched?.c || 0) > 0 ? 1 : 0,
    streak,
  };
}

// ---------- Запись ----------

async function getEarnedMap() {
  const db = await getDb();
  const rows = await db.getAllAsync('SELECT id, earned_at FROM achievements');
  return new Map(rows.map(r => [r.id, r.earned_at]));
}

/**
 * Проверяет все достижения, записывает новые в БД, возвращает массив новых.
 */
export async function checkAchievements() {
  const db = await getDb();
  const metrics = await collectMetrics();
  const earned = await getEarnedMap();
  const now = Date.now();
  const newlyEarned = [];

  for (const a of ACHIEVEMENTS) {
    if (earned.has(a.id)) continue;
    const current = metrics[a.metric] || 0;
    if (current >= a.target) {
      try {
        await db.runAsync(
          'INSERT OR IGNORE INTO achievements (id, earned_at) VALUES (?, ?)',
          [a.id, now]
        );
        newlyEarned.push({ ...a, earned_at: now });
      } catch {}
    }
  }

  return newlyEarned;
}

/**
 * Возвращает полное состояние: все достижения + прогресс + earned_at.
 */
export async function getAchievementsState() {
  const metrics = await collectMetrics();
  const earned = await getEarnedMap();

  return ACHIEVEMENTS.map(a => {
    const current = metrics[a.metric] || 0;
    const isEarned = earned.has(a.id);
    const progress = Math.min(1, a.target > 0 ? current / a.target : 0);
    return {
      ...a,
      current,
      progress,
      earned: isEarned,
      earned_at: earned.get(a.id) || null,
    };
  });
}

/**
 * Сводка: сколько всего собрано, сколько в процессе, ближайшие к завершению.
 */
export async function getAchievementsSummary() {
  const all = await getAchievementsState();
  const earned = all.filter(a => a.earned);
  const inProgress = all
    .filter(a => !a.earned && a.current > 0)
    .sort((x, y) => y.progress - x.progress);
  return {
    total: all.length,
    earned: earned.length,
    earnedList: earned.sort((x, y) => (y.earned_at || 0) - (x.earned_at || 0)),
    inProgress,
    all,
  };
}

// ---------- Сброс (только для диагностики) ----------

/**
 * Удаляет запись о достижении. Следующая проверка (checkAchievements)
 * либо выдаст его заново (если метрика дотягивает), либо оставит
 * в «в процессе».
 */
export async function resetAchievement(id) {
  const db = await getDb();
  await db.runAsync('DELETE FROM achievements WHERE id = ?', [id]);
}

/**
 * Удаляет ВСЕ достижения. Используется только для теста анимации.
 */
export async function resetAllAchievements() {
  const db = await getDb();
  await db.runAsync('DELETE FROM achievements');
}