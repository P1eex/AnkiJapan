// src/data/kanaStrokes.js
// Импортируем JSON-файлы целиком. Metro-бандлер Expo умеет это делать.
import hiraganaData from 'kana-svg-data/dist/allHiragana.json';
import katakanaData from 'kana-svg-data/dist/allKatakana.json';

// Превращаем массивы в объекты с ключом по символу (например, 'あ')
function indexByChar(arr) {
  return arr.reduce((acc, item) => {
    // item.charCode — десятичный Unicode. String.fromCharCode даёт сам символ.
    acc[String.fromCharCode(item.charCode)] = item;
    return acc;
  }, {});
}

export const STROKES_BY_CHAR = {
  ...indexByChar(hiraganaData),
  ...indexByChar(katakanaData),
};