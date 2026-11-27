// check-dict.mjs
import Database from 'better-sqlite3';

const db = new Database('dict_check.sqlite');

console.log('columns:');
console.log(db.prepare("PRAGMA table_info(dict_entries)").all());

console.log('\nmizu:');
console.log(
  db.prepare(
    "SELECT kanji, kana, pitch FROM dict_entries WHERE kana LIKE '%みず%' LIMIT 3"
  ).all()
);

console.log(
  '\nwith pitch:',
  db.prepare('SELECT COUNT(*) AS c FROM dict_entries WHERE pitch IS NOT NULL').get()
);
console.log(
  'total:',
  db.prepare('SELECT COUNT(*) AS c FROM dict_entries').get()
);