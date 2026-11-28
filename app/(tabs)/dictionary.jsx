// app/(tabs)/dictionary.jsx
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator, Button, Card, Searchbar, Snackbar, Text, useTheme,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import KanaRowPicker from '../../src/components/KanaRowPicker';
import {
  getEntriesByKanaRow, searchDictionary, getKanaRowCount,
} from '../../src/dict/rows';
import { getDictDb } from '../../src/dict';
import { kanaToRomaji, kanaToCyrillic } from '../../src/utils/transliterate';
import { useVoicevox } from '../../src/voicevox/useVoicevox';
import { recordEvent } from '../../src/stats';

const RESULT_LIMIT = 120;
const PAGE_SIZE = 100;
const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');

function splitVariants(raw) {
  if (!raw) return [];
  const pieces = Array.isArray(raw)
    ? raw.flatMap(v => String(v).split(/[,，]/))
    : String(raw).split(/[,，]/);
  const seen = new Set();
  const out = [];
  for (const p of pieces) {
    const v = p.trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

const EntryCard = memo(function EntryCard({ item, theme, voicevoxDisabled, onSpeak }) {
  const kanjiList = useMemo(() => splitVariants(item.kanji), [item.kanji]);
  const kanaList  = useMemo(() => splitVariants(item.kana),  [item.kana]);

  return (
    <Card style={styles.card} mode="elevated">
      <Card.Content>
        {kanjiList.length > 0 ? (
          <Text variant="titleLarge" style={{ marginBottom: 8 }}>
            {kanjiList.join('、')}
          </Text>
        ) : null}

        <View style={styles.kanaChipsRow}>
          {kanaList.map((kana, idx) => {
            const romaji = kanaToRomaji(kana);
            const transcription = kanaToCyrillic(kana);
            return (
              <Pressable
                key={`${kana}-${idx}`}
                onPress={() => onSpeak(kana)}
                disabled={voicevoxDisabled}
                style={({ pressed }) => [
                  styles.kanaItem,
                  { opacity: voicevoxDisabled ? 0.5 : pressed ? 0.7 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Озвучить ${kana}`}
              >
                <View style={styles.kanaLine}>
                  <Text variant="titleMedium" style={{ color: theme.colors.primary }}>
                    {kana}
                  </Text>
                  <MaterialCommunityIcons
                    name="volume-high"
                    size={18}
                    color={theme.colors.primary}
                    style={{ marginLeft: 8 }}
                  />
                </View>
                {(romaji || transcription) ? (
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {romaji}{romaji && transcription ? ' · ' : ''}{transcription}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {item.gloss_ru ? <Text variant="bodyMedium" style={{ marginTop: 4 }}>{item.gloss_ru}</Text> : null}
        {item.pitch ? (
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
            Тон: {item.pitch.split('').join('-')}
          </Text>
        ) : null}
      </Card.Content>
    </Card>
  );
});

export default function DictionaryScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams();
  const voicevox = useVoicevox();

  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const [rowSel, setRowSel] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(null);
  const [snack, setSnack] = useState({ visible: false, message: '' });

  // Пагинация для режима ряда/символа
  const [rowTotal, setRowTotal] = useState(0);
  const [rowOffset, setRowOffset] = useState(0);
  const [rowLoadingMore, setRowLoadingMore] = useState(false);

  const reqRef = useRef(0);

  const voicevoxDisabled = !voicevox.isReady || voicevox.synthesizing;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = await getDictDb();
        const row = await db.getFirstAsync('SELECT COUNT(*) AS c FROM dict_entries');
        if (!cancelled) setTotal(row?.c ?? 0);
      } catch {
        if (!cancelled) setTotal(0);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Загрузка первой страницы + count при выборе ряда/символа
  const loadRowPage = useCallback(async (sel) => {
    if (!sel) {
      setItems([]); setRowTotal(0); setRowOffset(0); setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [page, totalCount] = await Promise.all([
        getEntriesByKanaRow(sel.type, sel.row, {
          limit: PAGE_SIZE, offset: 0, char: sel.char || null,
        }),
        getKanaRowCount(sel.type, sel.row, sel.char || null),
      ]);
      setItems(page);
      setRowTotal(totalCount);
      setRowOffset(page.length);
    } catch {
      setItems([]);
      setRowTotal(0);
      setRowOffset(0);
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced поиск (только если нет выбранного ряда/символа)
  useEffect(() => {
    if (rowSel) return;
    const q = query.trim();
    if (!q) { setItems([]); setLoading(false); return; }
    const id = ++reqRef.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await searchDictionary(q, RESULT_LIMIT);
        if (id === reqRef.current) setItems(res);
      } catch {
        if (id === reqRef.current) setItems([]);
      } finally {
        if (id === reqRef.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, rowSel]);

  const onRowChange = useCallback((sel) => {
    setRowSel(sel);
    if (sel) setQuery('');
    loadRowPage(sel);
  }, [loadRowPage]);

  const onQueryChange = useCallback((v) => {
    setQuery(v);
    if (v.trim()) {
      setRowSel(null);
      setRowTotal(0);
      setRowOffset(0);
    }
  }, []);

  const onEndReached = useCallback(async () => {
    if (!rowSel) return;
    if (rowLoadingMore) return;
    if (rowOffset >= rowTotal) return;
    setRowLoadingMore(true);
    try {
      const page = await getEntriesByKanaRow(rowSel.type, rowSel.row, {
        limit: PAGE_SIZE, offset: rowOffset, char: rowSel.char || null,
      });
      if (page.length === 0) {
        // на всякий случай: нечего больше грузить
        setRowOffset(rowTotal);
      } else {
        setItems(prev => [...prev, ...page]);
        setRowOffset(o => o + page.length);
      }
    } finally {
      setRowLoadingMore(false);
    }
  }, [rowSel, rowOffset, rowTotal, rowLoadingMore]);

  const onSpeak = useCallback(async (text) => {
    if (!text) return;
    if (!voicevox.isReady) {
      setSnack({ visible: true, message: 'Голос ещё загружается' });
      return;
    }
    try {
      await voicevox.speak(text);
      recordEvent('speak', { text, mode: 'voicevox', context: 'dictionary' });
    } catch {
      setSnack({ visible: true, message: 'Не удалось озвучить' });
    }
  }, [voicevox.isReady, voicevox.speak]);

  const renderItem = useCallback(({ item }) => (
    <EntryCard
      item={item}
      theme={theme}
      voicevoxDisabled={voicevoxDisabled}
      onSpeak={onSpeak}
    />
  ), [theme, voicevoxDisabled, onSpeak]);

  const hasFilter = !!query.trim() || !!rowSel;

  const filterLabel = rowSel
    ? (rowSel.char ? `символ ${rowSel.char} (${kanaToRomaji(rowSel.char)})` : `ряд ${rowSel.row}`)
    : null;

  // Счётчик: в режиме ряда/символа — реальное количество из БД,
  // в режиме поиска — сколько пришло (поиск ограничен RESULT_LIMIT).
  const countLabel = rowSel
    ? `найдено: ${fmt(rowTotal)}`
    : `найдено: ${fmt(items.length)}`;

  const header = useMemo(() => (
    <View>
      <Searchbar
        placeholder="Кандзи, кана или русский перевод"
        value={query}
        onChangeText={onQueryChange}
        style={styles.search}
        inputStyle={styles.searchInput}
      />

      <View style={styles.actionsRow}>
        <Button
          mode="contained-tonal"
          icon="plus"
          compact
          onPress={() => router.push('/word/edit')}
          style={styles.actionBtn}
          contentStyle={styles.actionContent}
          labelStyle={styles.actionLabel}
        >
          Добавить в словарь
        </Button>
        <Button
          mode="outlined"
          icon="book-account"
          compact
          onPress={() => router.push('/my-words')}
          style={styles.actionBtn}
          contentStyle={styles.actionContent}
          labelStyle={styles.actionLabel}
        >
          Мои слова
        </Button>
      </View>

      <View style={styles.countRow}>
        <MaterialCommunityIcons name="database" size={14} color={theme.colors.onSurfaceVariant} />
        <Text variant="bodySmall" style={styles.countText}>
          {total != null ? `${fmt(total)} слов в словаре` : 'Загрузка…'}
        </Text>
      </View>

      <KanaRowPicker value={rowSel} onChange={onRowChange} />

      {filterLabel || (hasFilter && !loading) ? (
        <View style={styles.filterRow}>
          {filterLabel ? (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              Фильтр: {filterLabel} ({rowSel.type === 'katakana' ? 'катакана' : 'хирагана'})
            </Text>
          ) : (
            <View />
          )}
          {hasFilter && !loading ? (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {countLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  ), [query, rowSel, items.length, rowTotal, loading, total, hasFilter, filterLabel, countLabel, theme, router, onQueryChange, onRowChange]);

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <FlatList
        data={items}
        keyExtractor={(it) => String(it.rid)}
        renderItem={renderItem}
        ListHeaderComponent={header}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        windowSize={7}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        removeClippedSubviews
        onEndReached={onEndReached}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          rowLoadingMore ? (
            <ActivityIndicator style={{ marginVertical: 16 }} />
          ) : (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center', marginTop: 16 }}>
              Данные: JMdict © EDRDG, CC BY-SA 4.0. Тоны: Kanjium (CC BY-SA 4.0)
            </Text>
          )
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginVertical: 24 }} />
          ) : hasFilter ? (
            <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center', marginTop: 24 }}>
              Ничего не найдено.
            </Text>
          ) : (
            <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center', marginTop: 24 }}>
              Введите запрос или выберите ряд каны выше.
            </Text>
          )
        }
      />

      <Snackbar
        visible={snack.visible}
        onDismiss={() => setSnack({ visible: false, message: '' })}
        duration={2500}
      >
        {snack.message}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16 },
  search: { marginBottom: 10, borderRadius: 12 },
  searchInput: { fontSize: 14 },
  actionsRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  actionBtn: { flex: 1, borderRadius: 10 },
  actionContent: { paddingHorizontal: 6 },
  actionLabel: { fontSize: 12, marginLeft: 4, marginRight: 2 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  countText: { lineHeight: 18 },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  card: { marginBottom: 8, borderRadius: 12 },
  kanaChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kanaItem: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
    backgroundColor: 'rgba(103,80,164,0.05)',
  },
  kanaLine: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
});