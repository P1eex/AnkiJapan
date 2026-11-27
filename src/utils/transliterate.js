// src/utils/transliterate.js
// Преобразование ромадзи в русскую транскрипцию (система Поливанова)
// и каны в ромадзи/кириллицу.

const REPLACEMENTS = [
  ['kya', 'кя'], ['kyu', 'кю'], ['kyo', 'кё'],
  ['gya', 'гя'], ['gyu', 'гю'], ['gyo', 'гё'],
  ['sha', 'ся'], ['shu', 'сю'], ['sho', 'сё'], ['shi', 'си'],
  ['cha', 'тя'], ['chu', 'тю'], ['cho', 'тё'], ['chi', 'ти'],
  ['nya', 'ня'], ['nyu', 'ню'], ['nyo', 'нё'],
  ['hya', 'хя'], ['hyu', 'хю'], ['hyo', 'хё'],
  ['mya', 'мя'], ['myu', 'мю'], ['myo', 'мё'],
  ['rya', 'ря'], ['ryu', 'рю'], ['ryo', 'рё'],
  ['bya', 'бя'], ['byu', 'бю'], ['byo', 'бё'],
  ['pya', 'пя'], ['pyu', 'пю'], ['pyo', 'пё'],
  ['ja', 'дзя'], ['ju', 'дзю'], ['jo', 'дзё'], ['ji', 'дзи'],
  ['tsu', 'цу'],
  ['ka', 'ка'], ['ki', 'ки'], ['ku', 'ку'], ['ke', 'кэ'], ['ko', 'ко'],
  ['ga', 'га'], ['gi', 'ги'], ['gu', 'гу'], ['ge', 'гэ'], ['go', 'го'],
  ['sa', 'са'], ['su', 'су'], ['se', 'сэ'], ['so', 'со'],
  ['za', 'дза'], ['zu', 'дзу'], ['ze', 'дзэ'], ['zo', 'дзо'],
  ['ta', 'та'], ['te', 'тэ'], ['to', 'то'],
  ['da', 'да'], ['de', 'дэ'], ['do', 'до'],
  ['na', 'на'], ['ni', 'ни'], ['nu', 'ну'], ['ne', 'нэ'], ['no', 'но'],
  ['ha', 'ха'], ['hi', 'хи'], ['fu', 'фу'], ['he', 'хэ'], ['ho', 'хо'],
  ['ba', 'ба'], ['bi', 'би'], ['bu', 'бу'], ['be', 'бэ'], ['bo', 'бо'],
  ['pa', 'па'], ['pi', 'пи'], ['pu', 'пу'], ['pe', 'пэ'], ['po', 'по'],
  ['ma', 'ма'], ['mi', 'ми'], ['mu', 'му'], ['me', 'мэ'], ['mo', 'мо'],
  ['ya', 'я'], ['yu', 'ю'], ['yo', 'ё'],
  ['ra', 'ра'], ['ri', 'ри'], ['ru', 'ру'], ['re', 'рэ'], ['ro', 'ро'],
  ['wa', 'ва'], ['wo', 'о'],
  ['n', 'н'],
  ['a', 'а'], ['i', 'и'], ['u', 'у'], ['e', 'э'], ['o', 'о'],
];

const DOUBLE_CONSONANTS = [
  ['kk', 'кк'], ['tt', 'тт'], ['pp', 'пп'], ['ss', 'сс'],
  ['bb', 'бб'], ['dd', 'дд'], ['gg', 'гг'], ['mm', 'мм'],
  ['nn', 'нн'], ['rr', 'рр'], ['cc', 'кк'], ['ff', 'фф'],
  ['hh', 'хх'], ['jj', 'дж'], ['ll', 'лл'], ['qq', 'кк'],
  ['vv', 'вв'], ['ww', 'вв'],
];

// --- Ограниченный кэш, чтобы не рос бесконечно ---
const MAX_CACHE = 5000;
const cyrCache = new Map();
const romajiCache = new Map();

function cacheSet(map, key, value) {
  if (map.size >= MAX_CACHE) map.clear();
  map.set(key, value);
}

export function romajiToCyrillic(romaji) {
  if (!romaji) return '';
  const cached = cyrCache.get(romaji);
  if (cached !== undefined) return cached;

  let s = romaji.toLowerCase();
  s = s.replace(/ou/g, 'о:');
  s = s.replace(/oo/g, 'о:');
  s = s.replace(/uu/g, 'у:');
  s = s.replace(/ei/g, 'эй');
  for (const [rom, cyr] of DOUBLE_CONSONANTS) s = s.split(rom).join(cyr);
  for (const [rom, cyr] of REPLACEMENTS) s = s.split(rom).join(cyr);

  cacheSet(cyrCache, romaji, s);
  return s;
}

export function getTranscription(example) {
  if (!example) return '';
  if (example.transcription) return example.transcription;
  return romajiToCyrillic(example.romaji);
}

const HIRAGANA_TO_ROMAJI = {
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
  'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'を': 'wo', 'ゎ': 'wa',
  'ん': 'n',
  'ゔ': 'vu',
};

const YOON = {
  'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
  'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
  'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
  'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
  'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
  'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
  'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
  'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
  'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
  'ぢゃ': 'ja', 'ぢゅ': 'ju', 'ぢょ': 'jo',
  'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
  'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
};

function katakanaToHiragana(str) {
  return str.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

function firstConsonant(romaji) {
  if (!romaji) return '';
  if (romaji.startsWith('ch')) return 't';
  if (romaji.startsWith('ts')) return 't';
  if (romaji.startsWith('sh')) return 's';
  if (romaji.startsWith('j')) return 'j';
  return romaji[0];
}

export function kanaToRomaji(kana) {
  if (!kana) return '';
  const cached = romajiCache.get(kana);
  if (cached !== undefined) return cached;

  const s = katakanaToHiragana(String(kana));
  let result = '';
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    const next = s[i + 1];

    if (ch === 'っ') {
      if (next) {
        const combo = YOON[next + (s[i + 2] || '')];
        let nextRomaji = combo;
        if (!nextRomaji) {
          const nextHira = next + (s[i + 2] || '');
          if ('ゃゅょ'.includes(s[i + 2])) {
            nextRomaji = YOON[nextHira] || HIRAGANA_TO_ROMAJI[next] || '';
          } else {
            nextRomaji = HIRAGANA_TO_ROMAJI[next] || '';
          }
        }
        result += firstConsonant(nextRomaji);
      }
      i++;
      continue;
    }

    if (ch === 'ー' || ch === '－') {
      const last = result[result.length - 1];
      if (last && 'aiueo'.includes(last)) result += last;
      i++;
      continue;
    }

    if (next && 'ゃゅょ'.includes(next)) {
      const combo = YOON[ch + next];
      if (combo) {
        result += combo;
        i += 2;
        continue;
      }
    }

    const romaji = HIRAGANA_TO_ROMAJI[ch];
    result += romaji !== undefined ? romaji : ch;
    i++;
  }

  cacheSet(romajiCache, kana, result);
  return result;
}

export function kanaToCyrillic(kana) {
  return romajiToCyrillic(kanaToRomaji(kana));
}

// ------------------------------------------------------------------
// Обратные функции: ромадзи/кириллица → кана (для поиска в словаре).
// ------------------------------------------------------------------

const ROMAJI_TO_HIRAGANA = {
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
  ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  sa: 'さ', shi: 'し', su: 'す', se: 'せ', so: 'そ',
  za: 'ざ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  ta: 'た', chi: 'ち', tsu: 'つ', te: 'て', to: 'と',
  da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
  ha: 'は', hi: 'ひ', fu: 'ふ', he: 'へ', ho: 'ほ',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
  pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
  ya: 'や', yu: 'ゆ', yo: 'よ',
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  wa: 'わ', wo: 'を', n: 'ん',
  vu: 'ゔ',
  kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ',
  gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ',
  sha: 'しゃ', shu: 'しゅ', sho: 'しょ',
  ja: 'じゃ', ju: 'じゅ', jo: 'じょ',
  cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ',
  nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ',
  hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ',
  bya: 'びゃ', byu: 'びゅ', byo: 'びょ',
  pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ',
  mya: 'みゃ', myu: 'みゅ', myo: 'みょ',
  rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ',
};

const DOUBLE_CONSONANT_LETTERS = 'kgsztdnhbpmyrw';

export function romajiToKana(romaji) {
  if (!romaji) return '';
  // Оставляем апостроф — он маркер ん перед гласной/y: kan'i → かんい
  const s = String(romaji).toLowerCase().replace(/[^a-z']/g, '');
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];

    // tch / cch → っ (matcha = まっちゃ, maccha = まっちゃ)
    if ((c === 't' || c === 'c') && s[i + 1] === 'c' && s[i + 2] === 'h') {
      out += 'っ';
      i++;
      continue;
    }

    // Удвоенная согласная → っ
    if (c !== 'n' && i + 1 < s.length && s[i + 1] === c
        && DOUBLE_CONSONANT_LETTERS.includes(c)) {
      out += 'っ';
      i++;
      continue;
    }

    // n → ん
    if (c === 'n') {
      const next = s[i + 1];
      if (next === "'") {            // kan'i → かんい
        out += 'ん';
        i += 2;
        continue;
      }
      if (!next || !'aiueoy'.includes(next)) { // перед согласной или в конце
        out += 'ん';
        i++;
        continue;
      }
    }

    let matched = false;
    for (const len of [3, 2, 1]) {
      if (i + len > s.length) continue;
      const sub = s.slice(i, i + len);
      if (ROMAJI_TO_HIRAGANA[sub]) {
        out += ROMAJI_TO_HIRAGANA[sub];
        i += len;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += c;
      i++;
    }
  }
  return out;
}

// Обратная карта «кириллица → ромадзи» — строим из существующих REPLACEMENTS
// и DOUBLE_CONSONANTS. Длинные ключи приоритетнее.
const CYR_TO_ROMAJI = (() => {
  const map = {
    'о:': 'ou',
    'у:': 'uu',
    'эй': 'ei',
  };
  const entries = [...REPLACEMENTS, ...DOUBLE_CONSONANTS]
    .sort((a, b) => b[1].length - a[1].length);
  for (const [rom, cyr] of entries) {
    if (!map[cyr]) map[cyr] = rom;
  }
  return map;
})();

export function cyrillicToKana(cyr) {
  if (!cyr) return '';
  const s = String(cyr).toLowerCase();
  let romaji = '';
  let i = 0;
  while (i < s.length) {
    let matched = false;
    for (const len of [3, 2, 1]) {
      if (i + len > s.length) continue;
      const sub = s.slice(i, i + len);
      if (CYR_TO_ROMAJI[sub]) {
        romaji += CYR_TO_ROMAJI[sub];
        i += len;
        matched = true;
        break;
      }
    }
    if (!matched) i++; // неизвестный символ — пропускаем
  }
  return romajiToKana(romaji);
}

export function detectScript(text) {
  if (!text) return 'empty';
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(text)) return 'kana';
  if (/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(text)) return 'kanji';
  if (/[\u0400-\u04FF]/.test(text)) return 'cyrillic';
  if (/[a-zA-Z]/.test(text)) return 'romaji';
  return 'other';
}