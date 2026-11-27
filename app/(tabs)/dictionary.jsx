// app/(tabs)/dictionary.jsx
import { useState, useCallback, useRef, memo, useMemo, useDeferredValue, useEffect } from 'react';
import {
  View, FlatList, StyleSheet, Pressable, Keyboard, Alert, ScrollView,
} from 'react-native';
import {
  Text, Searchbar, useTheme, Chip, ActivityIndicator, Snackbar, Button,
  Divider, IconButton, Portal, Modal, SegmentedButtons,
} from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  getDictSize, searchAllDict, getByKanaRow, getKanaRowCount,
  getExamplesForKana, getSymbolCount,
} from '../../src/dict';
import {
  getSearchHistory, addToSearchHistory, clearSearchHistory,
} from '../../src/dict/searchHistory';
import { deleteUserWord } from '../../src/userDict';
import AddToDeckModal from '../../src/components/AddToDeckModal';
import { useVoicevox } from '../../src/voicevox/useVoicevox';
import { getPitchDisplay } from '../../src/utils/pitch';
import { kanaToRomaji, kanaToCyrillic } from '../../src/utils/transliterate';

const KANA_ROWS = [
  { label: 'あ', preview: 'あいうえお', chars: ['あ','い','う','え','お','ぁ','ぃ','ぅ','ぇ','ぉ','ア','イ','ウ','エ','オ','ァ','ィ','ゥ','ェ','ォ'] },
  { label: 'か', preview: 'かきくけこ', chars: ['か','き','く','け','こ','が','ぎ','ぐ','げ','ご','カ','キ','ク','ケ','コ','ガ','ギ','グ','ゲ','ゴ'] },
  { label: 'さ', preview: 'さしすせそ', chars: ['さ','し','す','せ','そ','ざ','じ','ず','ぜ','ぞ','サ','シ','ス','セ','ソ','ザ','ジ','ズ','ゼ','ゾ'] },
  { label: 'た', preview: 'たちつてと', chars: ['た','ち','つ','て','と','だ','ぢ','づ','で','ど','っ','タ','チ','ツ','テ','ト','ダ','ヂ','ヅ','デ','ド','ッ'] },
  { label: 'な', preview: 'なにぬねの', chars: ['な','に','ぬ','ね','の','ナ','ニ','ヌ','ネ','ノ'] },
  { label: 'は', preview: 'はひふへほ', chars: ['は','ひ','ふ','へ','ほ','ば','び','ぶ','べ','ぼ','ぱ','ぴ','ぷ','ぺ','ぽ','ハ','ヒ','フ','ヘ','ホ','バ','ビ','ブ','ベ','ボ','パ','ピ','プ','ペ','ポ'] },
  { label: 'ま', preview: 'まみむめも', chars: ['ま','み','む','め','も','マ','ミ','ム','メ','モ'] },
  { label: 'や', preview: 'やゆよ', chars: ['や','ゆ','よ','ゃ','ゅ','ょ','ヤ','ユ','ヨ','ャ','ュ','ョ'] },
  { label: 'ら', preview: 'らりるれろ', chars: ['ら','り','る','れ','ろ','ラ','リ','ル','レ','ロ'] },
  { label: 'わ', preview: 'わをん', chars: ['わ','を','ゎ','ん','ワ','ヲ','ヮ','ン'] },
];

const POS_LABEL = {
  n: 'сущ.', 'n-suf': 'сущ. (суффикс)', 'n-pref': 'сущ. (префикс)',
  v1: 'глагол (1-я гр.)', 'v5u': 'глагол (5-я гр., -у)', 'v5k': 'глагол (5-я гр., -к)',
  'v5s': 'глагол (5-я гр., -с)', 'v5t': 'глагол (5-я гр., -т)', 'v5n': 'глагол (5-я гр., -н)',
  'v5b': 'глагол (5-я гр., -б)', 'v5m': 'глагол (5-я гр., -м)', 'v5r': 'глагол (5-я гр., -р)',
  'v5g': 'глагол (5-я гр., -г)', 'vs-i': 'глагол (irregular)', vk: 'глагол (irregular)',
  'adj-i': 'прил. (い)', 'adj-na': 'прил. (な)', 'adj-no': 'прил. (の)',
  adv: 'наречие', 'adv-to': 'наречие (と)', prt: 'частица', conj: 'союз',
  int: 'междометие', exp: 'выражение', num: 'числительное',
  ctr: 'счётный суффикс', pn: 'местоимение',
};

function posLabel(posStr) {
  if (!posStr) return '';
  try {
    const arr = JSON.parse(posStr);
    if (!Array.isArray(arr)) return '';
    return Array.from(new Set(arr)).map((p) => POS_LABEL[p] || p).filter(Boolean).join(', ');
  } catch { return ''; }
}

function isHiraganaChar(c) {
  const code = c.codePointAt(0);
  return code >= 0x3040 && code <= 0x309F;
}
function isKatakanaChar(c) {
  const code = c.codePointAt(0);
  return code >= 0x30A0 && code <= 0x30FF;
}

const DictEntry = memo(function DictEntry({
  item, expanded, onToggle, onSpeak, onEdit, onDelete, onAddToDeck,
  voicevoxDisabled, theme,
}) {
  const isUser = item.source === 'user';
  const pos = useMemo(() => posLabel(item.pos), [item.pos]);
  const kanaArr = useMemo(() => (
    Array.isArray(item.kana) ? item.kana
      : String(item.kana || '').split(',').map(s => s.trim()).filter(Boolean)
  ), [item.kana]);
  const kanjiArr = useMemo(() => (
    Array.isArray(item.kanji) ? item.kanji
      : String(item.kanji || '').split(',').map(s => s.trim()).filter(Boolean)
  ), [item.kanji]);
  const pitch = useMemo(() => {
    if (item.pitch) return item.pitch.split('').join('-');
    for (const k of kanaArr) {
      const p = getPitchDisplay(k);
      if (p) return p;
    }
    return null;
  }, [item.pitch, kanaArr]);
  const transcriptions = useMemo(() => {
    const out = [];
    for (const k of kanaArr) {
      const romaji = kanaToRomaji(k);
      const cyr = kanaToCyrillic(k);
      if (!cyr) continue;
      if (out.some(t => t.cyr === cyr)) continue;
      out.push({ kana: k, romaji, cyr });
    }
    return out;
  }, [kanaArr]);

  return (
    <Pressable
      onPress={() => onToggle(item.id)}
      style={[
        styles.entry,
        { borderColor: isUser ? theme.colors.primary : theme.colors.outlineVariant },
      ]}
    >
      <View style={styles.entryHeader}>
        <View style={{ flex: 1 }}>
          <View style={styles.chipsRow}>
            {isUser ? (
              <Chip compact icon="account-edit" style={styles.myChip} textStyle={styles.chipText}>
                моё
              </Chip>
            ) : null}
            {kanjiArr.map(k => (
              <Chip key={`kanji-${k}`} compact style={styles.chip} textStyle={styles.chipText}>
                {k}
              </Chip>
            ))}
            {kanaArr.map(k => (
              <Chip
                key={`kana-${k}`}
                compact
                icon="volume-medium"
                onPress={() => onSpeak(k)}
                disabled={voicevoxDisabled}
                style={styles.chip}
                textStyle={[styles.chipText, { color: theme.colors.primary }]}
              >
                {k}
              </Chip>
            ))}
            {item.common ? (
              <Text variant="labelSmall" style={{ color: theme.colors.tertiary, alignSelf: 'center' }}>
                част.
              </Text>
            ) : null}
          </View>

          {transcriptions.length > 0 ? (
            <View style={{ marginTop: 6 }}>
              {transcriptions.map(t => (
                <Text
                  key={t.kana}
                  variant="bodySmall"
                  style={{ color: theme.colors.onSurfaceVariant }}
                >
                  {t.romaji} · {t.cyr}
                </Text>
              ))}
            </View>
          ) : null}

          <Text
            variant="bodyMedium"
            style={{ marginTop: 6 }}
            numberOfLines={expanded ? undefined : 2}
          >
            {item.gloss_ru}
          </Text>

          {pos ? (
            <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
              {pos}
            </Text>
          ) : null}

          {isUser && item.notes ? (
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant, marginTop: 4, fontStyle: 'italic' }}
            >
              {item.notes}
            </Text>
          ) : null}

          {pitch ? (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
              Тон: {pitch} (H — высокий, L — низкий)
            </Text>
          ) : null}
        </View>
      </View>

      {expanded ? (
        <View style={styles.expandedBlock}>
          <Divider style={{ marginVertical: 8 }} />
          {isUser ? (
            <View style={styles.actionsRow}>
              <Button
                compact mode="outlined" icon="playlist-plus"
                onPress={() => onAddToDeck(item)}
                style={styles.actionBtn} contentStyle={styles.actionBtnContent}
              >
                В колоду
              </Button>
              <Button
                compact mode="outlined" icon="pencil"
                onPress={() => onEdit(item.id)}
                style={styles.actionBtn} contentStyle={styles.actionBtnContent}
              >
                Изменить
              </Button>
              <Button
                compact mode="outlined" icon="trash-can-outline"
                onPress={() => onDelete(item.id)}
                textColor={theme.colors.error}
                style={styles.actionBtn} contentStyle={styles.actionBtnContent}
              >
                Удалить
              </Button>
            </View>
          ) : (
            <Button
              compact mode="outlined" icon="playlist-plus"
              onPress={() => onAddToDeck(item)}
            >
              В колоду
            </Button>
          )}
        </View>
      ) : null}
    </Pressable>
  );
});

function RowPicker({ row, theme, onPickAll, onPickSymbol, onClose }) {
  const hira = useMemo(() => row?.chars.filter(isHiraganaChar) || [], [row]);
  const kata = useMemo(() => row?.chars.filter(isKatakanaChar) || [], [row]);
  const [tab, setTab] = useState('hiragana');

  useMemo(() => {
    if (!row) return;
    if (hira.length > 0) setTab('hiragana');
    else if (kata.length > 0) setTab('katakana');
  }, [row]);

  const activeChars = tab === 'hiragana' ? hira : kata;
  const activeColor = tab === 'hiragana' ? theme.colors.primary : theme.colors.tertiary;

  return (
    <Portal>
      <Modal
        visible={row !== null}
        onDismiss={onClose}
        contentContainerStyle={styles.pickerContainer}
      >
        <View style={[styles.pickerContent, { backgroundColor: theme.colors.surface }]}>
          <Text variant="titleMedium">Ряд {row?.preview || ''}</Text>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
            Выберите весь ряд или отдельный символ
          </Text>

          <Button
            mode="contained-tonal"
            icon="format-list-bulleted"
            onPress={onPickAll}
            style={{ marginTop: 12 }}
          >
            Весь ряд
          </Button>

          <Divider style={{ marginVertical: 12 }} />

          {hira.length > 0 && kata.length > 0 ? (
            <SegmentedButtons
              value={tab}
              onValueChange={setTab}
              buttons={[
                { value: 'hiragana', label: `Хирагана (${hira.length})` },
                { value: 'katakana', label: `Катакана (${kata.length})` },
              ]}
              style={{ marginBottom: 12 }}
            />
          ) : null}

          <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
            <View style={styles.pickerGrid}>
              {activeChars.map(c => (
                <Pressable
                  key={c}
                  onPress={() => onPickSymbol(c)}
                  style={({ pressed }) => [
                    styles.symbolTile,
                    {
                      borderColor: theme.colors.outlineVariant,
                      backgroundColor: pressed ? theme.colors.surfaceVariant : theme.colors.surface,
                    },
                  ]}
                >
                  <Text style={[styles.symbolChar, { color: activeColor }]}>
                    {c}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          <Button mode="text" onPress={onClose} style={{ marginTop: 8 }}>
            Закрыть
          </Button>
        </View>
      </Modal>
    </Portal>
  );
}

export default function DictionaryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const voicevox = useVoicevox();

  const [size, setSize] = useState(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [activeRow, setActiveRow] = useState(null);
  const [activeSymbol, setActiveSymbol] = useState(null);
  const [activeRowTotal, setActiveRowTotal] = useState(0);
  const [expandedId, setExpandedId] = useState(null);
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [history, setHistory] = useState([]);

  const [rowPicker, setRowPicker] = useState(null);
  const [addPayload, setAddPayload] = useState(null);
  const [bulkLoading, setBulkLoading] = useState(false);

  const deferredQuery = useDeferredValue(query);
  const isStale = query !== deferredQuery;

  const debounceRef = useRef(null);
  const requestIdRef = useRef(0);
  const queryRef = useRef('');
  queryRef.current = query;

  const reloadHistory = useCallback(async () => {
    try {
      const h = await getSearchHistory();
      setHistory(h);
    } catch {}
  }, []);

  useEffect(() => { reloadHistory(); }, [reloadHistory]);

  const runSearch = useCallback(async (q, opts = {}) => {
    const myId = ++requestIdRef.current;
    setSearching(true);
    setActiveRow(null);
    setActiveSymbol(null);
    try {
      const rows = await searchAllDict(q, 100);
      if (myId === requestIdRef.current) {
        setResults(rows);
        // сохраняем в историю: либо явный submit (force), либо успех
        if (opts.saveHistory && (rows.length > 0 || opts.force)) {
          const text = String(q || '').trim();
          if (text) {
            addToSearchHistory(text).then(() => reloadHistory());
          }
        }
      }
    } finally {
      if (myId === requestIdRef.current) setSearching(false);
    }
  }, [reloadHistory]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      reloadHistory();
      (async () => {
        try {
          const n = await getDictSize();
          if (!cancelled) setSize(n);
        } catch {
          if (!cancelled) setSize(0);
        }
        const incoming = typeof params.q === 'string' ? params.q.trim() : '';
        if (incoming && !cancelled) {
          setQuery(incoming);
          runSearch(incoming, { saveHistory: true, force: true });
          router.setParams({ q: undefined });
        } else if (!cancelled && queryRef.current.trim()) {
          runSearch(queryRef.current, { saveHistory: false });
        }
      })();
      return () => { cancelled = true; };
    }, [params.q, runSearch, router, reloadHistory])
  );

  const onChangeQuery = useCallback((text) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.trim().length === 0) {
      setResults([]);
      setActiveRow(null);
      setActiveSymbol(null);
      return;
    }
    debounceRef.current = setTimeout(() => {
      runSearch(text, { saveHistory: true });
    }, 180);
  }, [runSearch]);

  const openRowPicker = useCallback((row) => {
    setRowPicker(row);
  }, []);

  const onPickAllRow = useCallback(async (row) => {
    if (!row) return;
    setRowPicker(null);
    Keyboard.dismiss();
    setQuery('');
    setActiveSymbol(null);
    setSearching(true);
    setActiveRow(row);
    try {
      const [rows, total] = await Promise.all([
        getByKanaRow(row.chars, 2000),
        getKanaRowCount(row.chars),
      ]);
      setResults(rows);
      setActiveRowTotal(total);
    } finally {
      setSearching(false);
    }
  }, []);

  const onPickSymbol = useCallback(async (char, parentRow) => {
    setRowPicker(null);
    Keyboard.dismiss();
    setQuery('');
    setActiveRow(null);
    setSearching(true);
    setActiveSymbol({ char, count: 0, parentRow });
    try {
      const [rows, total] = await Promise.all([
        getExamplesForKana(char, 2000),
        getSymbolCount(char),
      ]);
      setResults(rows);
      setActiveSymbol({ char, count: total, parentRow });
    } finally {
      setSearching(false);
    }
  }, []);

  const backToRow = useCallback(() => {
    if (!activeSymbol?.parentRow) return;
    const parent = activeSymbol.parentRow;
    setActiveSymbol(null);
    setActiveRow(null);
    setResults([]);
    setQuery('');
    setActiveRowTotal(0);
    setRowPicker(parent);
  }, [activeSymbol]);

  const exitMode = useCallback(() => {
    setActiveRow(null);
    setActiveSymbol(null);
    setResults([]);
    setQuery('');
    setActiveRowTotal(0);
  }, []);

  const speak = useCallback(async (text) => {
    if (!voicevox.isReady) {
      setSnack({ visible: true, message: 'Голос ещё загружается' });
      return;
    }
    try { await voicevox.speak(text); }
    catch { setSnack({ visible: true, message: 'Не удалось озвучить' }); }
  }, [voicevox.isReady, voicevox.speak]);

  const onToggle = useCallback((id) => {
    setExpandedId(prev => (prev === id ? null : id));
  }, []);

  const onEditWord = useCallback((id) => {
    router.push(`/word/edit?id=${encodeURIComponent(id)}`);
  }, [router]);

  const onDeleteWord = useCallback((id) => {
    Alert.alert('Удалить слово?', 'Это действие нельзя отменить.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить', style: 'destructive',
        onPress: async () => {
          try {
            await deleteUserWord(id);
            if (queryRef.current.trim()) {
              runSearch(queryRef.current, { saveHistory: false });
            }
          } catch {
            setSnack({ visible: true, message: 'Не удалось удалить' });
          }
        },
      },
    ]);
  }, [runSearch]);

  const openAddToDeck = useCallback((entry) => {
    const source = entry.source === 'user' ? 'user' : 'dict';
    const title = (entry.kanji?.[0] || entry.kana?.[0] || '') + ' — ' + (entry.gloss_ru || '');
    setAddPayload({ entries: [entry], source, label: title });
  }, []);

  const onBulkAddRow = useCallback(async () => {
    if (!activeRow || bulkLoading) return;
    setBulkLoading(true);
    try {
      const rows = await getByKanaRow(activeRow.chars, 50000);
      if (rows.length === 0) {
        setSnack({ visible: true, message: 'Нет слов в этом ряду' });
        return;
      }
      setAddPayload({
        entries: rows,
        source: 'dict',
        label: `Все слова ряда «${activeRow.preview}» — ${rows.length}`,
      });
    } catch {
      setSnack({ visible: true, message: 'Не удалось загрузить слова ряда' });
    } finally {
      setBulkLoading(false);
    }
  }, [activeRow, bulkLoading]);

  const onBulkAddSymbol = useCallback(async () => {
    if (!activeSymbol || bulkLoading) return;
    setBulkLoading(true);
    try {
      const rows = await getExamplesForKana(activeSymbol.char, 50000);
      if (rows.length === 0) {
        setSnack({ visible: true, message: 'Нет слов с этим символом' });
        return;
      }
      setAddPayload({
        entries: rows,
        source: 'dict',
        label: `Все слова с «${activeSymbol.char}» — ${rows.length}`,
      });
    } catch {
      setSnack({ visible: true, message: 'Не удалось загрузить слова' });
    } finally {
      setBulkLoading(false);
    }
  }, [activeSymbol, bulkLoading]);

  const onPickHistory = useCallback((q) => {
    setQuery(q);
    runSearch(q, { saveHistory: true, force: true });
  }, [runSearch]);

  const onClearHistory = useCallback(async () => {
    await clearSearchHistory();
    setHistory([]);
  }, []);

  const onAdded = (deck, added, skipped) => {
    setAddPayload(null);
    let msg = `Добавлено в «${deck.name}»: ${added}`;
    if (skipped > 0) msg += ` (пропущено: ${skipped})`;
    setSnack({ visible: true, message: msg });
  };

  const voicevoxDisabled = useMemo(
    () => !voicevox.isReady || voicevox.synthesizing,
    [voicevox.isReady, voicevox.synthesizing]
  );

  const renderItem = useCallback(
    ({ item }) => (
      <DictEntry
        item={item}
        expanded={expandedId === item.id}
        onToggle={onToggle}
        onSpeak={speak}
        onEdit={onEditWord}
        onDelete={onDeleteWord}
        onAddToDeck={openAddToDeck}
        voicevoxDisabled={voicevoxDisabled}
        theme={theme}
      />
    ),
    [expandedId, onToggle, speak, onEditWord, onDeleteWord, openAddToDeck, voicevoxDisabled, theme]
  );

  const showEmptyState = !query.trim() && !activeRow && !activeSymbol;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <View style={styles.top}>
        <View style={styles.searchRow}>
          <Searchbar
            placeholder="Поиск: 水, みず, mizu, мидзу, вода…"
            value={query}
            onChangeText={onChangeQuery}
            onSubmitEditing={() => runSearch(query, { saveHistory: true, force: true })}
            style={styles.search}
          />
          <IconButton
            icon="plus"
            mode="contained"
            size={22}
            onPress={() => router.push('/word/edit')}
            style={styles.addBtn}
          />
        </View>

        {activeSymbol ? (
          <View style={styles.activeBlock}>
            <View style={styles.navRow}>
              <Button
                icon="arrow-left" mode="text" compact
                onPress={exitMode}
                contentStyle={styles.navBtnContent}
                labelStyle={styles.navBtnLabel}
              >
                К рядам
              </Button>
              {activeSymbol.parentRow ? (
                <Button
                  icon="arrow-left" mode="text" compact
                  onPress={backToRow}
                  contentStyle={styles.navBtnContent}
                  labelStyle={styles.navBtnLabel}
                >
                  К ряду {activeSymbol.parentRow.label}
                </Button>
              ) : null}
            </View>
            <View style={styles.infoRow}>
              <View style={{ flex: 1 }}>
                <Text variant="bodySmall" numberOfLines={1}>Символ {activeSymbol.char}</Text>
                <Text
                  variant="labelSmall"
                  style={{ color: theme.colors.onSurfaceVariant }}
                  numberOfLines={1}
                >
                  {activeSymbol.count.toLocaleString('ru-RU')} слов
                </Text>
              </View>
              <Button
                mode="contained-tonal"
                icon="playlist-plus"
                compact
                loading={bulkLoading}
                disabled={bulkLoading || activeSymbol.count === 0}
                onPress={onBulkAddSymbol}
              >
                В колоду
              </Button>
            </View>
          </View>
        ) : activeRow ? (
          <View style={styles.activeBar}>
            <Button
              icon="arrow-left" mode="text" compact
              onPress={exitMode}
              contentStyle={styles.navBtnContent}
              labelStyle={styles.navBtnLabel}
            >
              К рядам
            </Button>
            <Text variant="bodySmall" style={{ flex: 1 }} numberOfLines={1}>
              Ряд {activeRow.preview} · {activeRowTotal.toLocaleString('ru-RU')}
            </Text>
            <Button
              mode="contained-tonal"
              icon="playlist-plus"
              compact
              loading={bulkLoading}
              disabled={bulkLoading || activeRowTotal === 0}
              onPress={onBulkAddRow}
            >
              В колоду
            </Button>
          </View>
        ) : (
          <View>
            {history.length > 0 ? (
              <View style={styles.historyBlock}>
                <View style={styles.historyHeader}>
                  <MaterialCommunityIcons
                    name="history"
                    size={16}
                    color={theme.colors.onSurfaceVariant}
                  />
                  <Text
                    variant="labelMedium"
                    style={{ color: theme.colors.onSurfaceVariant, marginLeft: 6, flex: 1 }}
                  >
                    Недавние запросы
                  </Text>
                  <Pressable onPress={onClearHistory} hitSlop={8}>
                    <Text variant="labelSmall" style={{ color: theme.colors.primary }}>
                      Очистить
                    </Text>
                  </Pressable>
                </View>
                <View style={styles.historyChips}>
                  {history.map(h => (
                    <Chip
                      key={h}
                      compact
                      icon="magnify"
                      onPress={() => onPickHistory(h)}
                      style={styles.historyChip}
                      textStyle={styles.historyChipText}
                    >
                      {h}
                    </Chip>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.rowsHeader}>
              <MaterialCommunityIcons
                name="view-grid-outline"
                size={16}
                color={theme.colors.onSurfaceVariant}
              />
              <Text
                variant="labelMedium"
                style={{ color: theme.colors.onSurfaceVariant, marginLeft: 6 }}
              >
                Ряды годзюона · нажмите, чтобы выбрать ряд или символ
              </Text>
            </View>
            <View style={styles.rowsGrid}>
              {KANA_ROWS.map(row => (
                <Pressable
                  key={row.label}
                  onPress={() => openRowPicker(row)}
                  style={({ pressed }) => [
                    styles.rowTile,
                    {
                      borderColor: theme.colors.outlineVariant,
                      backgroundColor: pressed ? theme.colors.surfaceVariant : theme.colors.surface,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.colors.primary,
                      fontSize: 14,
                      fontWeight: '600',
                      letterSpacing: 0.5,
                    }}
                  >
                    {row.preview}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </View>

      {searching && results.length === 0 ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : showEmptyState ? (
        <View style={styles.emptyState}>
          <MaterialCommunityIcons
            name="book-search"
            size={64}
            color={theme.colors.onSurfaceVariant}
          />
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant, marginTop: 8, textAlign: 'center' }}
          >
            {size === null
              ? 'Открываю словарь…'
              : `В словаре ${size.toLocaleString('ru-RU')} статей с русским переводом`}
          </Text>
          <Text
            variant="bodySmall"
            style={{
              color: theme.colors.onSurfaceVariant,
              marginTop: 6, textAlign: 'center', paddingHorizontal: 24,
            }}
          >
            Введите запрос на русском, кане, кандзи или транскрипции. Либо выберите ряд каны выше.
          </Text>
          <View style={styles.emptyActions}>
            <Button
              mode="outlined" icon="plus"
              onPress={() => router.push('/word/edit')}
              style={styles.emptyActionBtn}
            >
              Добавить слово
            </Button>
            <Button
              mode="outlined" icon="notebook-outline"
              onPress={() => router.push('/my-words')}
              style={styles.emptyActionBtn}
            >
              Мои слова
            </Button>
          </View>
          <Text
            variant="labelSmall"
            style={{
              color: theme.colors.outline,
              marginTop: 24, textAlign: 'center', paddingHorizontal: 24,
            }}
          >
            Данные: JMdict © EDRDG, CC BY-SA 4.0 · Тоны: Kanjium (CC BY-SA 4.0)
          </Text>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {isStale ? (
            <View
              style={[
                styles.staleBar,
                { backgroundColor: theme.colors.secondaryContainer },
              ]}
            >
              <ActivityIndicator size={12} color={theme.colors.onSecondaryContainer} />
              <Text
                variant="labelSmall"
                style={{ color: theme.colors.onSecondaryContainer, marginLeft: 6 }}
              >
                Поиск…
              </Text>
            </View>
          ) : null}

          <FlatList
            data={results}
            keyExtractor={item => String(item.id)}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            removeClippedSubviews
            initialNumToRender={12}
            maxToRenderPerBatch={12}
            windowSize={7}
            ListEmptyComponent={
              <Text style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant, marginTop: 24 }}>
                Ничего не найдено
              </Text>
            }
          />
        </View>
      )}

      <Snackbar
        visible={snack.visible}
        onDismiss={() => setSnack({ visible: false, message: '' })}
        duration={2800}
      >
        {snack.message}
      </Snackbar>

      <RowPicker
        row={rowPicker}
        theme={theme}
        onPickAll={() => rowPicker && onPickAllRow(rowPicker)}
        onPickSymbol={(c) => onPickSymbol(c, rowPicker)}
        onClose={() => setRowPicker(null)}
      />

      <AddToDeckModal
        visible={addPayload !== null}
        entries={addPayload?.entries || []}
        source={addPayload?.source || 'dict'}
        label={addPayload?.label || ''}
        onClose={() => setAddPayload(null)}
        onAdded={onAdded}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { padding: 12, paddingBottom: 4 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  search: { flex: 1 },
  addBtn: { margin: 0 },

  historyBlock: { marginBottom: 12 },
  historyHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  historyChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  historyChip: { height: 32 },
  historyChipText: { fontSize: 13, marginVertical: 0 },

  rowsHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 2 },
  rowsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rowTile: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },

  activeBar: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, gap: 4 },
  activeBlock: { paddingVertical: 4 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  navBtnContent: { paddingHorizontal: 4 },
  navBtnLabel: { fontSize: 13, marginLeft: 2, marginRight: 4 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },

  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyActions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  emptyActionBtn: { flex: 1 },
  listContent: { padding: 12, paddingBottom: 24 },

  staleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginHorizontal: 12,
    marginBottom: 4,
    borderRadius: 8,
  },

  entry: { padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 8 },
  entryHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  chip: { marginRight: 0, height: 32 },
  myChip: { marginRight: 0, height: 32, backgroundColor: 'transparent' },
  chipText: { fontSize: 15, marginVertical: 0 },
  expandedBlock: { marginTop: 4 },
  actionsRow: { flexDirection: 'row', gap: 6 },
  actionBtn: { flex: 1, borderRadius: 8 },
  actionBtnContent: { paddingHorizontal: 4 },

  pickerContainer: { paddingHorizontal: 16, paddingVertical: 24, justifyContent: 'center' },
  pickerContent: { padding: 16, borderRadius: 16 },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  symbolTile: {
    width: 52, height: 52, borderRadius: 10, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  symbolChar: { fontSize: 24, lineHeight: 30 },
});