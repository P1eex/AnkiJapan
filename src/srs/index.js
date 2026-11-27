// src/srs/index.js
// Компактный FSRS-4.5 без внешних зависимостей.
// Параметры — стандартные FSRS-4.5 (19 штук), target retention = 0.9.
//
// Состояния карточки:
//   0 = New, 1 = Learning, 2 = Review, 3 = Relearning
//
// Оценки:
//   1 = Again (не вспомнил), 2 = Hard, 3 = Good, 4 = Easy

export const Rating = {
  Again: 1,
  Hard: 2,
  Good: 3,
  Easy: 4,
};

export const State = {
  New: 0,
  Learning: 1,
  Review: 2,
  Relearning: 3,
};

// Параметры FSRS-4.5 (по умолчанию)
const W = [
  0.40255, 1.18385, 3.173, 15.69105,
  7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925, 1.9395,
  0.11, 0.29605, 2.2698, 0.2315,
  2.9898, 0.51655, 0.6621,
];

const DECAY = -0.5;
const FACTOR = 19 / 81; // ≈ 0.2346
const TARGET_RETENTION = 0.9;
const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_INTERVAL_DAYS = 1;

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

// Кривая забывания: R(t, S) = (1 + FACTOR * t / S)^DECAY
function retrievability(elapsedDays, stability) {
  if (!Number.isFinite(stability) || stability <= 0) return 0;
  const t = Math.max(0, elapsedDays);
  return Math.pow(1 + FACTOR * t / stability, DECAY);
}

// Начальная сложность D_0(G)
function initDifficulty(rating) {
  return clamp(
    W[4] - Math.exp(W[5] * (rating - 1)) + 1,
    MIN_DIFFICULTY,
    MAX_DIFFICULTY
  );
}

// Начальная стабильность S_0(G)
function initStability(rating) {
  return Math.max(0.1, W[rating - 1]);
}

// Обновление сложности после успеха/провала
function nextDifficulty(difficulty, rating) {
  const d = difficulty - W[6] * (rating - 3);
  // Mean reversion к D_0(Easy)
  const dRev = W[7] * initDifficulty(Rating.Easy) + (1 - W[7]) * d;
  return clamp(dRev, MIN_DIFFICULTY, MAX_DIFFICULTY);
}

// Обновление стабильности при успехе
function nextStabilitySuccess(difficulty, stability, r, rating) {
  const hardPenalty = rating === Rating.Hard ? W[15] : 1;
  const easyBonus = rating === Rating.Easy ? W[16] : 1;
  const sNew =
    stability *
    (1 +
      Math.exp(W[8]) *
        (11 - difficulty) *
        Math.pow(stability, -W[9]) *
        (Math.exp(W[10] * (1 - r)) - 1) *
        hardPenalty *
        easyBonus);
  return Math.max(0.1, sNew);
}

// Обновление стабильности при провале
function nextStabilityFail(difficulty, stability, r) {
  const sNew =
    W[11] *
    Math.pow(difficulty, -W[12]) *
    (Math.pow(stability + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - r));
  return Math.max(0.1, Math.min(sNew, stability));
}

// Интервал (в днях) из стабильности при target retention
function nextInterval(stability) {
  const interval =
    (stability / FACTOR) *
    (Math.pow(TARGET_RETENTION, 1 / DECAY) - 1);
  return Math.max(MIN_INTERVAL_DAYS, Math.round(interval));
}

/**
 * Пустая (новая) карточка.
 */
export function createEmptyCard(now = Date.now()) {
  return {
    due: now,
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    state: State.New,
    last_review: null,
  };
}

/**
 * Пересчёт карточки после ответа.
 * @param {object} card  Текущее состояние (stability, difficulty, state, ...)
 * @param {number} rating 1..4 (Rating)
 * @param {number} now    Timestamp (мс)
 * @returns {{ card: object, review: { rating, reviewed_at, interval_days } }}
 */
export function schedule(card, rating, now = Date.now()) {
  if (![1, 2, 3, 4].includes(rating)) {
    throw new Error(`Invalid rating: ${rating}`);
  }

  const current = {
    stability: Number.isFinite(card.stability) ? card.stability : 0,
    difficulty: Number.isFinite(card.difficulty) ? card.difficulty : 0,
    state: card.state ?? State.New,
    reps: card.reps || 0,
    lapses: card.lapses || 0,
    last_review: card.last_review || null,
    elapsed_days: card.elapsed_days || 0,
    scheduled_days: card.scheduled_days || 0,
    due: card.due || now,
  };

  let stability;
  let difficulty;
  let state;
  let reps = current.reps;
  let lapses = current.lapses;
  let elapsedDays = 0;

  if (current.state === State.New) {
    // Первый ответ на новую карточку
    stability = initStability(rating);
    difficulty = initDifficulty(rating);
    state = State.Review;
    reps = 1;
    elapsedDays = 0;
  } else {
    // Повторение
    const lastReview = current.last_review || now;
    elapsedDays = Math.max(0, (now - lastReview) / DAY_MS);
    const r = retrievability(elapsedDays, current.stability);

    if (rating === Rating.Again) {
      stability = nextStabilityFail(current.difficulty, current.stability, r);
      difficulty = nextDifficulty(current.difficulty, rating);
      state = State.Review;
      reps = current.reps + 1;
      lapses = current.lapses + 1;
    } else {
      stability = nextStabilitySuccess(
        current.difficulty,
        current.stability,
        r,
        rating
      );
      difficulty = nextDifficulty(current.difficulty, rating);
      state = State.Review;
      reps = current.reps + 1;
    }
  }

  const intervalDays = nextInterval(stability);
  const due = now + intervalDays * DAY_MS;

  return {
    card: {
      due,
      stability,
      difficulty,
      elapsed_days: Math.round(elapsedDays),
      scheduled_days: intervalDays,
      reps,
      lapses,
      state,
      last_review: now,
    },
    review: {
      rating,
      reviewed_at: now,
      interval_days: intervalDays,
      elapsed_days: Math.round(elapsedDays),
    },
  };
}

/**
 * Утилита: сколько дней до следующего повторения при текущей стабильности.
 */
export function previewInterval(card, rating, now = Date.now()) {
  const { card: next } = schedule(card, rating, now);
  return next.scheduled_days;
}