// app/(tabs)/dictionary.jsx
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Button, Card, IconButton, Searchbar, Text, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import KanaRowPicker from '../../src/components/KanaRowPicker';
import { getEntriesByKanaRow, searchDictionary } from '../../src/dict/rows';
import { getDictDb } from '../../src/dict';
import { kanaToRomaji, kanaToCyrillic } from '../../src/utils/transliterate';
import { useVoicevox } from '../../src/voicevox/useVoicevox';
import { recordEvent } from '../../src/stats';

const RESULT_LIMIT = 120;
const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');

const EntryCard = memo(function EntryCard({ item, theme, voicevoxDisabled, voicevoxLoading, onSpeak }) {
  const kana = item.kana[0] || '';
  const kanji = item.kanji[0] || null;
  const romaji = kanaToRomaji(kana);
  const transcription = kanaToCyrillic(kana);
  return (
    <Card style={styles.card} mode="elevated">
      <Card.Content>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <View style={styles.kanaLine}>
              {kanji ? <Text variant="titleLarge" style={{ marginRight: 8 }}>{kanji}</Text> : null}
              <Text variant="titleMedium" style={{ color: theme.colors.primary }}>{kana}</Text>
            </View>
            {(romaji || transcription) ? (
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {romaji}{romaji && transcription ? ' · ' : ''}{transcription}
              </Text>
            ) : null}
          </View>
          <View style={styles.speak}>
            <IconButton icon="volume-high" size={18} onPress={() => onSpeak(kana, 'system')} />
            <IconButton icon="tortoise" size={18} onPress={() => onSpeak(kana, 'slow')} />
            <IconButton icon="account-voice" size={18} onPress={() => onSpeak(kana, 'voicevox')} disabled={voicevoxDisabled} loading={voicevoxLoading} />
          </View>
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
  const reqRef = useRef(0);

  const voicevoxDisabled = !voicevox.isReady || voicevox.synthesizing;
  const voicevoxLoading = voicevox.isLoading || voicevox.synthesizing;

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

  useEffect(() => {
    const id = ++reqRef.current;
    const q = query.trim();
    if (!q && !rowSel) { setItems([]); setLoading(false); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = q
          ? await searchDictionary(q, RESULT_LIMIT)
          : await getEntriesByKanaRow(rowSel.type, rowSel.row, RESULT_LIMIT, rowSel.char || null);
        if (id === reqRef.current) setItems(res);
      } catch {
        if (id === reqRef.current) setItems([]);
      } finally {
        if (id === reqRef.current) setLoading(false);
      }
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [query, rowSel]);

  const onRowChange = useCallback((sel) => {
    setRowSel(sel);
    if (sel) setQuery('');
  }, []);

  const onQueryChange = useCallback((v) => {
    setQuery(v);
    if (v.trim()) setRowSel(null);
  }, []);

  const onSpeak = useCallback((text, mode) => {
    if (!text) return;
    if (mode === 'voicevox') voicevox.speak(text);
    else Speech.speak(text, { language: 'ja-JP', rate: mode === 'slow' ? 0.5 : 0.9 });
    recordEvent('speak', { text, mode, context: 'dictionary' });
  }, [voicevox]);

  const renderItem = useCallback(({ item }) => (
    <EntryCard
      item={item}
      theme={theme}
      voicevoxDisabled={voicevoxDisabled}
      voicevoxLoading={voicevoxLoading}
      onSpeak={onSpeak}
    />
  ), [theme, voicevoxDisabled, voicevoxLoading, onSpeak]);

  const hasFilter = !!query.trim() || !!rowSel;

  const filterLabel = rowSel
    ? (rowSel.char ? `символ ${rowSel.char} (${kanaToRomaji(rowSel.char)})` : `ряд ${rowSel.row}`)
    : null;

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

      {/* Количество слов — простой текст, без чипа, чтобы не обрезался */}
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
              Фильтр: {filterLabel} · {rowSel.type === 'katakana' ? 'катакана' : 'хирагана'}
            </Text>
          ) : (
            <View />
          )}
          {hasFilter && !loading ? (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              найдено: {fmt(items.length)}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  ), [query, rowSel, items.length, loading, total, hasFilter, filterLabel, theme, router, onQueryChange, onRowChange]);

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
        ListFooterComponent={
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center', marginTop: 16 }}>
            Данные: JMdict © EDRDG, CC BY-SA 4.0 · Тоны: Kanjium (CC BY-SA 4.0)
          </Text>
        }
      />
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
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8 },
  card: { marginBottom: 8, borderRadius: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kanaLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  speak: { flexDirection: 'row' },
});