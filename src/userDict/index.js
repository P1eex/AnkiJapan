// src/userDict/index.js
// Пользовательский словарь: слова, добавленные самим пользователем.
// Живёт в ankijapan.db (writeable), а не в dict.sqlite (read-only).

import { getDb } from '../db';

function uid() {
  return 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

// Приводим строку БД к форме, совместимой с DictEntry из словаря
function normalize(row) {
  if (!row) return null;
  return {
    id: row.id,
    kanji: row.kanji ? [row.kanji] : [],
    kana: row.kana ? [row.kana] : [],
    gloss_ru: row.gloss_ru,
    pitch: row.pitch,
    pos: null,
    common: 0,
    notes: row.notes,
    source: 'user',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function firstChar(str) {
  const arr = Array.from(String(str || ''));
  return arr.length > 0 ? arr[0] : null;
}

export async function addUserWord({ kanji, kana, gloss_ru, notes, pitch }) {
  const k = String(kana || '').trim();
  const g = String(gloss_ru || '').trim();
  if (!k || !g) throw new Error('Нужны чтение (кана) и перевод');

  const db = await getDb();
  const now = Date.now();
  const id = uid();
  await db.runAsync(
    `INSERT INTO user_words
       (id, kanji, kana, gloss_ru, notes, pitch, first_kana, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      String(kanji || '').trim() || null,
      k,
      g,
      String(notes || '').trim() || null,
      String(pitch || '').trim() || null,
      firstChar(k),
      now,
      now,
    ]
  );
  return id;
}

export async function updateUserWord(id, patch) {
  const db = await getDb();
  const current = await db.getFirstAsync('SELECT * FROM user_words WHERE id = ?', [id]);
  if (!current) throw new Error('Слово не найдено');

  const kana = patch.kana !== undefined ? String(patch.kana).trim() : current.kana;
  const gloss = patch.gloss_ru !== undefined ? String(patch.gloss_ru).trim() : current.gloss_ru;
  if (!kana || !gloss) throw new Error('Нужны чтение (кана) и перевод');

  const kanji = patch.kanji !== undefined ? (String(patch.kanji).trim() || null) : current.kanji;
  const notes = patch.notes !== undefined ? (String(patch.notes).trim() || null) : current.notes;
  const pitch = patch.pitch !== undefined ? (String(patch.pitch).trim() || null) : current.pitch;

  await db.runAsync(
    `UPDATE user_words
        SET kanji = ?, kana = ?, gloss_ru = ?, notes = ?, pitch = ?, first_kana = ?, updated_at = ?
      WHERE id = ?`,
    [kanji, kana, gloss, notes, pitch, firstChar(kana), Date.now(), id]
  );
}

export async function deleteUserWord(id) {
  const db = await getDb();
  await db.runAsync('DELETE FROM user_words WHERE id = ?', [id]);
}

export async function getUserWordById(id) {
  const db = await getDb();
  const row = await db.getFirstAsync('SELECT * FROM user_words WHERE id = ?', [id]);
  return normalize(row);
}

export async function getUserWords(limit = 500, offset = 0) {
  const db = await getDb();
  const rows = await db.getAllAsync(
    'SELECT * FROM user_words ORDER BY created_at DESC LIMIT ? OFFSET ?',
    [limit, offset]
  );
  return rows.map(normalize);
}

export async function getUserWordCount() {
  const db = await getDb();
  const row = await db.getFirstAsync('SELECT COUNT(*) AS c FROM user_words');
  return row?.c || 0;
}

export async function searchUserWords(query, limit = 50) {
  const q = String(query || '').trim();
  if (!q) return [];
  const db = await getDb();
  const like = `%${q}%`;
  const rows = await db.getAllAsync(
    `SELECT * FROM user_words
      WHERE kana LIKE ?
         OR (kanji IS NOT NULL AND kanji LIKE ?)
         OR gloss_ru LIKE ?
         OR (notes IS NOT NULL AND notes LIKE ?)
      ORDER BY updated_at DESC
      LIMIT ?`,
    [like, like, like, like, limit]
  );
  return rows.map(normalize);
}