// app/lesson/[char].jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, View, Animated, PanResponder } from 'react-native';
import {
  Appbar, Text, Button, Card, Divider, useTheme, IconButton,
  ActivityIndicator, Snackbar,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import { STROKES_BY_CHAR } from '../../src/data/kanaStrokes';
import { EXAMPLES } from '../../src/data/kanaExamples';
import { ALL_KANA } from '../../src/data/kana';
import { getDb } from '../../src/db';
import {
  getTranscription, kanaToRomaji, kanaToCyrillic,
} from '../../src/utils/transliterate';
import { getPitchDisplay } from '../../src/utils/pitch';
import { useVoicevox } from '../../src/voicevox/useVoicevox';
import { recordEvent } from '../../src/stats';
import { getCachedExamplesForKana, getExamplesForKana, getDictDb } from '../../src/dict';
import AddToDeckModal from '../../src/components/AddToDeckModal';
import StrokeOrderAnimation from '../../src/components/StrokeOrderAnimation';

const DICT_EXAMPLES_LIMIT = 5;

function dictRowToExample(row) {
  const kana = Array.isArray(row.kana) ? (row.kana[0] || '') : String(row.kana || '').split(',')[0].trim();
  const kanji = Array.isArray(row.kanji) ? (row.kanji[0] || null) : (String(row.kanji || '').split(',')[0].trim() || null);
  return {
    kanji,
    kana,
    russian: row.gloss_ru || '',
    pitch: row.pitch || null,
    romaji: kanaToRomaji(kana),
    transcription: kanaToCyrillic(kana),
  };
}

function hardcodedToExample(ex) {
  return {
    kanji: null,
    kana: ex.word,
    russian: ex.russian,
    pitch: getPitchDisplay(ex.word),
    romaji: ex.romaji,
    transcription: getTranscription(ex),
  };
}

// Примеры для слога: слова, начинающиеся с него
async function fetchPrefixExamples(prefix, limit) {
  const db = await getDictDb();
  const rows = await db.getAllAsync(
    `SELECT e.kanji, e.kana, e.pitch, GROUP_CONCAT(s.gloss_ru, ' | ') AS gloss_ru
       FROM dict_entries e JOIN dict_senses s ON s.entry_id = e.id
      WHERE e.kana LIKE ?
      GROUP BY e.id
      ORDER BY e.common DESC, e.id ASC
      LIMIT ?`,
    [prefix + '%', limit]
  );
  return rows.map(dictRowToExample);
}

function LessonBody({ char, insets, voicevox }) {
  const theme = useTheme();
  const router = useRouter();
  const kanaInfo = ALL_KANA.find((k) => k.char === char);
  const chars = useMemo(() => Array.from(char), [char]);
  const isYoon = chars.length > 1;
  const hasStrokes = chars.every(c => (STROKES_BY_CHAR[c]?.strokes || []).length > 0);

  const [learned, setLearned] = useState(false);
  const [examples, setExamples] = useState([]);
  const [examplesLoading, setExamplesLoading] = useState(true);
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [addPayload, setAddPayload] = useState(null);
  const [bulkLoading, setBulkLoading] = useState(false);

  const loadLearned = useCallback(async () => {
    const db = await getDb();
    const row = await db.getFirstAsync('SELECT learned FROM kana WHERE char = ?', [char]);
    setLearned(row?.learned === 1);
  }, [char]);

  useEffect(() => {
    loadLearned();
    recordEvent('lesson_view', { char });
  }, [loadLearned, char]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setExamplesLoading(true);
      try {
        let list = [];
        if (isYoon) {
          list = await fetchPrefixExamples(char, DICT_EXAMPLES_LIMIT);
        } else {
          const rows = await getCachedExamplesForKana(char, DICT_EXAMPLES_LIMIT);
          list = rows.length > 0 ? rows.map(dictRowToExample) : [];
        }
        if (cancelled) return;
        if (list.length > 0) setExamples(list);
        else {
          const fallback = (EXAMPLES[char] || []).slice(0, DICT_EXAMPLES_LIMIT);
          setExamples(fallback.map(hardcodedToExample));
        }
      } catch {
        if (!cancelled) {
          const fallback = (EXAMPLES[char] || []).slice(0, DICT_EXAMPLES_LIMIT);
          setExamples(fallback.map(hardcodedToExample));
        }
      } finally {
        if (!cancelled) setExamplesLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [char, isYoon]);

  const toggleLearned = async () => {
    const db = await getDb();
    const next = learned ? 0 : 1;
    await db.runAsync('UPDATE kana SET learned = ? WHERE char = ?', [next, char]);
    setLearned(!learned);
    if (next === 1) {
      recordEvent('char_learned', { kana_id: kanaInfo?.id || null, kana_char: char, source: 'lesson' });
    }
  };

  const speakChar = () => {
    Speech.speak(char, { language: 'ja-JP', rate: 0.9 });
    recordEvent('speak', { text: char, mode: 'system', context: 'char' });
  };

  const speakCharVoicevox = async () => {
    if (!voicevox.isReady) return;
    await voicevox.speak(char);
    recordEvent('speak', { text: char, mode: 'voicevox', context: 'char' });
  };

  const speakExample = (text, mode) => {
    if (!text) return;
    if (mode === 'voicevox') voicevox.speak(text);
    else Speech.speak(text, { language: 'ja-JP', rate: mode === 'slow' ? 0.5 : 0.9 });
    recordEvent('speak', { text, mode, context: 'example' });
  };

  const goToDictionary = () => router.push(`/dictionary?q=${encodeURIComponent(char)}`);

  const openAddExampleToDeck = useCallback((ex) => {
    const entry = {
      id: `ex:${ex.kana}:${ex.kanji || ''}`,
      kanji: ex.kanji ? [ex.kanji] : [],
      kana: [ex.kana],
      gloss_ru: ex.russian || '',
      pitch: ex.pitch || null,
      source: 'dict',
    };
    setAddPayload({
      entries: [entry],
      source: 'dict',
      label: `${ex.kanji || ex.kana} — ${ex.russian || ''}`,
    });
  }, []);

  const onAddAllToDeck = async () => {
    if (bulkLoading) return;
    setBulkLoading(true);
    try {
      let entries = [];
      if (isYoon) {
        const list = await fetchPrefixExamples(char, 50000);
        entries = list.map(ex => ({
          id: `ex:${ex.kana}:${ex.kanji || ''}`,
          kanji: ex.kanji ? [ex.kanji] : [],
          kana: [ex.kana],
          gloss_ru: ex.russian || '',
          pitch: ex.pitch || null,
          source: 'dict',
        }));
      } else {
        entries = await getExamplesForKana(char, 50000);
      }
      if (entries.length === 0) {
        setSnack({ visible: true, message: 'Нет слов с этим символом' });
        return;
      }
      setAddPayload({ entries, source: 'dict', label: `Все слова с «${char}» — ${entries.length}` });
    } catch {
      setSnack({ visible: true, message: 'Не удалось загрузить слова' });
    } finally {
      setBulkLoading(false);
    }
  };

  const onAdded = (deck, added, skipped) => {
    setAddPayload(null);
    let msg = `Добавлено в «${deck.name}»: ${added}`;
    if (skipped > 0) msg += ` (пропущено: ${skipped})`;
    setSnack({ visible: true, message: msg });
  };

  const voicevoxLoading = voicevox.isLoading || voicevox.synthesizing;
  const voicevoxDisabled = !voicevox.isReady || voicevox.synthesizing;

  return (
    <>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}>
        <View style={styles.charContainer}>
          <View style={styles.yoonRow}>
            {chars.map((c, i) => (
              <Text key={i} style={[styles.bigChar, i > 0 ? styles.bigCharSmall : null]}>{c}</Text>
            ))}
          </View>
          <Text variant="titleMedium">{kanaInfo?.romaji} · {kanaInfo?.russian}</Text>
        </View>

        <View style={styles.actionRow}>
          <Button icon="volume-high" mode="outlined" onPress={speakChar} style={styles.actionButton} compact contentStyle={styles.buttonContent} labelStyle={styles.buttonLabel}>Символ</Button>
          <Button icon="account-voice" mode="outlined" onPress={speakCharVoicevox} loading={voicevoxLoading} disabled={voicevoxDisabled} style={styles.actionButton} compact contentStyle={styles.buttonContent} labelStyle={styles.buttonLabel}>Голос</Button>
          <Button icon={learned ? 'check-circle' : 'circle-outline'} mode="outlined" onPress={toggleLearned} style={styles.actionButton} compact contentStyle={styles.buttonContent} labelStyle={styles.buttonLabel}>{learned ? 'Изучено' : 'Отметить'}</Button>
        </View>

        {voicevox.isLoading && <Text variant="bodySmall" style={{ color: theme.colors.primary, marginTop: 6, textAlign: 'center' }}>Загрузка голоса…</Text>}
        {voicevox.isError && <Text variant="bodySmall" style={{ color: theme.colors.error, marginTop: 6, textAlign: 'center' }}>Голос не загрузился. Проверьте настройки голоса.</Text>}

        <Text variant="titleMedium" style={styles.sectionTitle}>Порядок написания</Text>
        {hasStrokes ? (
          <>
            <StrokeOrderAnimation char={char} />
            <Button icon="pencil" mode="outlined" onPress={() => router.push(`/practice/${encodeURIComponent(char)}`)} style={styles.practiceButton}>Тренировка написания</Button>
          </>
        ) : (
          <Text>Данные о штрихах не найдены.</Text>
        )}

        <Divider style={styles.divider} />
        <Text variant="titleMedium" style={styles.sectionTitle}>Примеры</Text>

        {examplesLoading ? (
          <ActivityIndicator style={{ marginVertical: 16 }} />
        ) : examples.length > 0 ? (
          <>
            {examples.map((ex, i) => (
              <Card key={i} style={styles.card}>
                <Card.Content>
                  <View style={styles.exampleHeader}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
                        {ex.kanji ? <Text variant="titleLarge" style={{ marginRight: 8 }}>{ex.kanji}</Text> : null}
                        <Text variant="titleMedium" style={{ color: theme.colors.primary }}>{ex.kana}</Text>
                      </View>
                      {ex.romaji || ex.transcription ? (
                        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                          {ex.romaji || ''}{ex.romaji && ex.transcription ? ' · ' : ''}{ex.transcription || ''}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.speakButtons}>
                      <IconButton icon="volume-high" size={20} onPress={() => speakExample(ex.kana, 'system')} />
                      <IconButton icon="tortoise" size={20} onPress={() => speakExample(ex.kana, 'slow')} />
                      <IconButton icon="account-voice" size={20} onPress={() => speakExample(ex.kana, 'voicevox')} disabled={voicevoxDisabled} loading={voicevoxLoading} />
                      <IconButton icon="playlist-plus" size={20} onPress={() => openAddExampleToDeck(ex)} accessibilityLabel="Добавить в колоду" />
                    </View>
                  </View>
                  <Text variant="bodyMedium" style={{ marginTop: 4 }}>{ex.russian}</Text>
                  {ex.pitch ? <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>Тон: {ex.pitch.split('').join('-')} (H — высокий, L — низкий)</Text> : null}
                </Card.Content>
              </Card>
            ))}
            <Button icon="book-search" mode="outlined" onPress={goToDictionary} style={styles.dictButton}>Больше в словаре</Button>
            <Button icon="playlist-plus" mode="contained-tonal" onPress={onAddAllToDeck} loading={bulkLoading} disabled={bulkLoading} style={styles.bulkButton}>Все слова в колоду</Button>
          </>
        ) : (
          <Text style={{ color: theme.colors.onSurfaceVariant }}>Примеры для этого символа не найдены.</Text>
        )}
      </ScrollView>

      <Snackbar visible={snack.visible} onDismiss={() => setSnack({ visible: false, message: '' })} duration={2800}>{snack.message}</Snackbar>
      <AddToDeckModal visible={addPayload !== null} entries={addPayload?.entries || []} source={addPayload?.source || 'dict'} label={addPayload?.label || ''} onClose={() => setAddPayload(null)} onAdded={onAdded} />
    </>
  );
}

export default function LessonScreen() {
  const { char } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const voicevox = useVoicevox();

  const initialChar = decodeURIComponent(char);
  const initialKanaInfo = ALL_KANA.find((k) => k.char === initialChar);
  const typeKana = useMemo(() => ALL_KANA.filter(k => k.type === initialKanaInfo?.type), [initialKanaInfo?.type]);
  const initialIndex = typeKana.findIndex(k => k.char === initialChar);

  const [idx, setIdx] = useState(initialIndex >= 0 ? initialIndex : 0);
  const [flipAnim] = useState(new Animated.Value(0));
  const [isFlipping, setIsFlipping] = useState(false);
  const [pendingIdx, setPendingIdx] = useState(null);
  const [flipDirection, setFlipDirection] = useState(1);

  const currentChar = typeKana[idx]?.char || initialChar;
  const pendingChar = pendingIdx !== null ? typeKana[pendingIdx]?.char : null;

  const canPrev = idx > 0;
  const canNext = idx < typeKana.length - 1;

  const navigate = useCallback((direction) => {
    if (isFlipping) return;
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= typeKana.length) return;

    setFlipDirection(direction);
    setPendingIdx(newIdx);
    setIsFlipping(true);

    Animated.timing(flipAnim, {
      toValue: 1,
      duration: 350,
      useNativeDriver: true,
    }).start(() => {
      setIdx(newIdx);
      setPendingIdx(null);
      setIsFlipping(false);
      flipAnim.setValue(0);
    });
  }, [idx, typeKana.length, isFlipping, flipAnim]);

  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        return Math.abs(gestureState.dx) > 20 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderRelease: (evt, gestureState) => {
        if (gestureState.dx > 60) navigateRef.current(-1);
        else if (gestureState.dx < -60) navigateRef.current(1);
      },
    })
  ).current;

  const currentRotate = flipAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', flipDirection > 0 ? '-90deg' : '90deg'],
  });
  const currentOpacity = flipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.3, 0],
  });
  const nextRotate = flipAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [flipDirection > 0 ? '90deg' : '-90deg', '0deg'],
  });
  const nextOpacity = flipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0.3, 1],
  });

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} {...panResponder.panHandlers}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title={`Урок: ${currentChar}`} />
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginRight: 16 }}>
          {idx + 1} / {typeKana.length}
        </Text>
      </Appbar.Header>

      <View style={styles.flex}>
        <Animated.View
          style={[styles.page, { opacity: currentOpacity, transform: [{ perspective: 1000 }, { rotateY: currentRotate }] }]}
          pointerEvents={isFlipping ? 'none' : 'auto'}
        >
          <LessonBody char={currentChar} insets={insets} voicevox={voicevox} />
        </Animated.View>

        {isFlipping && pendingChar && (
          <Animated.View
            style={[styles.page, { opacity: nextOpacity, transform: [{ perspective: 1000 }, { rotateY: nextRotate }] }]}
            pointerEvents="none"
          >
            <LessonBody char={pendingChar} insets={insets} voicevox={voicevox} />
          </Animated.View>
        )}
      </View>

      <View style={[styles.navBar, { backgroundColor: theme.colors.elevation?.level2 || theme.colors.surface, paddingBottom: insets.bottom + 8 }]}>
        <Button mode="outlined" icon="chevron-left" onPress={() => navigate(-1)} disabled={!canPrev || isFlipping} style={styles.navButton}>
          {canPrev ? typeKana[idx - 1].char : ''}
        </Button>
        <Button mode="outlined" icon="chevron-right" onPress={() => navigate(1)} disabled={!canNext || isFlipping} style={styles.navButton} contentStyle={styles.navButtonRight}>
          {canNext ? typeKana[idx + 1].char : ''}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { ...StyleSheet.absoluteFillObject },
  content: { padding: 16 },
  charContainer: { alignItems: 'center', marginBottom: 16 },
  yoonRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  bigChar: { fontSize: 120, lineHeight: 140 },
  bigCharSmall: { fontSize: 64, lineHeight: 80 },
  actionRow: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  actionButton: { flex: 1, borderRadius: 10 },
  buttonContent: { paddingHorizontal: 4 },
  buttonLabel: { fontSize: 11, marginLeft: 4, marginRight: 2 },
  practiceButton: { marginTop: 12, marginBottom: 8 },
  sectionTitle: { marginTop: 16, marginBottom: 8 },
  divider: { marginVertical: 16 },
  card: { marginBottom: 8 },
  exampleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  speakButtons: { flexDirection: 'row' },
  dictButton: { marginTop: 8 },
  bulkButton: { marginTop: 8 },
  navBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.1)',
  },
  navButton: { flex: 1, marginHorizontal: 4 },
  navButtonRight: { flexDirection: 'row-reverse' },
});