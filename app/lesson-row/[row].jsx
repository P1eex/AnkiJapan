// app/lesson-row/[row].jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import {
  Appbar, Text, Button, useTheme, ActivityIndicator, ProgressBar, IconButton,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import Svg, { Path, Circle, G, Text as SvgText } from 'react-native-svg';
import { getDb } from '../../src/db';
import { STROKES_BY_CHAR } from '../../src/data/kanaStrokes';
import { EXAMPLES } from '../../src/data/kanaExamples';
import {
  getTranscription, kanaToRomaji, kanaToCyrillic,
} from '../../src/utils/transliterate';
import { getPitchDisplay } from '../../src/utils/pitch';
import { useVoicevox } from '../../src/voicevox/useVoicevox';
import { startSession, finishSession, recordEvent } from '../../src/stats';
import { getCachedExamplesForKana } from '../../src/dict';

const ROW_NAMES = {
  vowels: 'Гласные', k: 'Ряд К', s: 'Ряд С', t: 'Ряд Т', n: 'Ряд Н',
  h: 'Ряд Х', m: 'Ряд М', y: 'Ряд Я', r: 'Ряд Р', w: 'Ряд В', nn: 'ん / ン',
};

const STROKE_WIDTH = 8;
const GHOST_STROKE_WIDTH = 8;
const STROKE_PAUSE_MS = 600;
const DICT_EXAMPLES_LIMIT = 5;

function getPathStart(d) {
  if (!d) return null;
  const m = String(d).match(/[Mm]\s*(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const x = parseFloat(m[1]);
  const y = parseFloat(m[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function StrokeAnimation({ strokes, size = 180 }) {
  const theme = useTheme();
  const [visibleCount, setVisibleCount] = useState(strokes.length);
  const [playing, setPlaying] = useState(false);
  const starts = strokes.map((s) => getPathStart(s.value));

  useEffect(() => {
    setVisibleCount(strokes.length);
    setPlaying(false);
  }, [strokes]);

  useEffect(() => {
    if (!playing) return;
    setVisibleCount(0);
    let cancelled = false;
    let idx = 0;
    const step = () => {
      if (cancelled) return;
      idx++;
      setVisibleCount(idx);
      if (idx < strokes.length) setTimeout(step, STROKE_PAUSE_MS);
      else setPlaying(false);
    };
    const t = setTimeout(step, 150);
    return () => { cancelled = true; clearTimeout(t); };
  }, [playing, strokes.length]);

  return (
    <View style={styles.svgContainer}>
      <Svg viewBox="0 0 1024 1024" width={size} height={size}>
        {strokes.map((stroke, i) => (
          <Path
            key={`ghost-${i}`} d={stroke.value} fill="none"
            stroke={theme.colors.outlineVariant} strokeWidth={GHOST_STROKE_WIDTH}
            strokeLinecap="round" strokeLinejoin="round" opacity={0.3}
          />
        ))}
        {strokes.map((stroke, i) => (
          <Path
            key={`stroke-${i}`} d={stroke.value} fill="none"
            stroke={theme.colors.primary} strokeWidth={STROKE_WIDTH}
            strokeLinecap="round" strokeLinejoin="round"
            opacity={i < visibleCount ? 1 : 0}
          />
        ))}
        {starts.map((s, i) => {
          if (!s || i >= visibleCount) return null;
          return (
            <G key={`num-${i}`}>
              <Circle cx={s.x} cy={s.y} r={46} fill={theme.colors.primary} />
              <SvgText x={s.x} y={s.y + 19} fill={theme.colors.onPrimary}
                fontSize={56} fontWeight="bold" textAnchor="middle">
                {i + 1}
              </SvgText>
            </G>
          );
        })}
      </Svg>
      <Button icon="play" mode="outlined" onPress={() => setPlaying(true)}
        disabled={playing} style={styles.playButton}>
        {playing ? 'Показываю...' : 'Показать по порядку'}
      </Button>
    </View>
  );
}

function dictRowToExample(row) {
  const kana = row.kana?.[0] || '';
  return {
    kanji: row.kanji?.[0] || null,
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

export default function LessonRowScreen() {
  const { row, type } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [items, setItems] = useState([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [examples, setExamples] = useState([]);
  const [examplesLoading, setExamplesLoading] = useState(true);

  const voicevox = useVoicevox();
  const sessionIdRef = useRef(null);
  const itemsRef = useRef([]);
  itemsRef.current = items;

  const load = useCallback(async () => {
    setLoading(true);
    const db = await getDb();
    const rows = await db.getAllAsync(
      'SELECT * FROM kana WHERE type = ? AND row = ? ORDER BY rowid',
      [type, row]
    );
    setItems(rows);
    setIdx(0);
    setLoading(false);

    if (rows.length > 0) {
      sessionIdRef.current = await startSession('lesson-row', {
        type, row, size: rows.length,
      });
    }
  }, [type, row]);

  useEffect(() => { load(); }, [load]);

  // Cleanup при выходе без "Завершить"
  useEffect(() => {
    return () => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      const list = itemsRef.current || [];
      finishSession(sid, {
        total: list.length,
        good: list.filter(i => i.learned).length,
        meta: { type, row, auto: true },
      });
      sessionIdRef.current = null;
    };
  }, [type, row]);

  const current = items[idx];

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    (async () => {
      setExamplesLoading(true);
      try {
        const rows = await getCachedExamplesForKana(current.char, DICT_EXAMPLES_LIMIT);
        if (cancelled) return;
        if (rows.length > 0) setExamples(rows.map(dictRowToExample));
        else {
          const fallback = (EXAMPLES[current.char] || []).slice(0, DICT_EXAMPLES_LIMIT);
          setExamples(fallback.map(hardcodedToExample));
        }
      } catch {
        if (!cancelled) {
          const fallback = (EXAMPLES[current.char] || []).slice(0, DICT_EXAMPLES_LIMIT);
          setExamples(fallback.map(hardcodedToExample));
        }
      } finally {
        if (!cancelled) setExamplesLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [current?.char]);

  const toggleLearned = async () => {
    if (!current) return;
    const next = current.learned ? 0 : 1;
    const db = await getDb();
    await db.runAsync('UPDATE kana SET learned = ? WHERE id = ?', [next, current.id]);
    setItems(prev => prev.map(it => it.id === current.id ? { ...it, learned: next } : it));
    if (next === 1) {
      recordEvent('char_learned', {
        kana_id: current.id, kana_char: current.char, source: 'lesson-row',
      });
    }
  };

  const speak = () => {
    if (current) Speech.speak(current.char, { language: 'ja-JP', rate: 0.9 });
  };

  const speakVoicevox = async () => {
    if (!current || !voicevox.isReady) return;
    await voicevox.speak(current.char);
  };

  const speakExample = (text, mode) => {
    if (!text) return;
    if (mode === 'voicevox') voicevox.speak(text);
    else {
      Speech.speak(text, {
        language: 'ja-JP',
        rate: mode === 'slow' ? 0.5 : 0.9,
      });
    }
    recordEvent('speak', { text, mode, context: 'example' });
  };

  const goToDictionary = () => {
    if (current) router.push(`/dictionary?q=${encodeURIComponent(current.char)}`);
  };

  const goNext = () => {
    if (idx + 1 < items.length) setIdx(idx + 1);
  };
  const goPrev = () => { if (idx > 0) setIdx(idx - 1); };

  const finish = async () => {
    const sid = sessionIdRef.current;
    if (sid) {
      const learnedCount = items.filter(i => i.learned).length;
      await finishSession(sid, {
        total: items.length,
        good: learnedCount,
        meta: { learned: learnedCount, viewed: idx + 1 },
      });
      sessionIdRef.current = null;
    }
    router.back();
  };

  if (loading) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={() => router.back()} />
          <Appbar.Content title="Урок" />
        </Appbar.Header>
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  if (!current) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={() => router.back()} />
          <Appbar.Content title="Урок" />
        </Appbar.Header>
        <Text style={{ padding: 16 }}>Символы не найдены.</Text>
      </View>
    );
  }

  const strokeData = STROKES_BY_CHAR[current.char];
  const learnedCount = items.filter(i => i.learned).length;
  const isLast = idx + 1 >= items.length;
  const voicevoxLoading = voicevox.isLoading || voicevox.synthesizing;
  const voicevoxDisabled = !voicevox.isReady || voicevox.synthesizing;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title={`Урок: ${ROW_NAMES[row] || row}`} />
      </Appbar.Header>

      <View style={styles.progressTop}>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          Символ {idx + 1} из {items.length} · изучено {learnedCount} из {items.length}
        </Text>
        <ProgressBar progress={(idx + 1) / items.length} style={styles.progressBar} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}>
        <View style={styles.charContainer}>
          <Text style={styles.bigChar}>{current.char}</Text>
          <Text variant="headlineSmall">{current.romaji}</Text>
          <Text variant="titleMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {current.russian}
          </Text>
        </View>

        <View style={styles.actionRow}>
          <Button icon="volume-high" mode="outlined" onPress={speak}
            style={styles.actionButton} compact
            contentStyle={styles.buttonContent} labelStyle={styles.buttonLabel}>
            Символ
          </Button>
          <Button icon="account-voice" mode="outlined" onPress={speakVoicevox}
            loading={voicevoxLoading} disabled={voicevoxDisabled}
            style={styles.actionButton} compact
            contentStyle={styles.buttonContent} labelStyle={styles.buttonLabel}>
            Голос
          </Button>
          <Button icon={current.learned ? 'check-circle' : 'circle-outline'}
            mode="outlined" onPress={toggleLearned}
            style={styles.actionButton} compact
            contentStyle={styles.buttonContent} labelStyle={styles.buttonLabel}>
            {current.learned ? 'Изучено' : 'Отметить'}
          </Button>
        </View>

        {strokeData && (
          <>
            <Text variant="titleSmall" style={styles.subheading}>Порядок написания</Text>
            <StrokeAnimation strokes={strokeData.strokes} />
            <Button icon="pencil" mode="outlined"
              onPress={() => router.push(`/practice/${encodeURIComponent(current.char)}`)}
              style={styles.practiceButton}>
              Тренировка написания
            </Button>
          </>
        )}

        <View style={{ marginTop: 24 }}>
          <Text variant="titleSmall" style={styles.subheading}>Примеры</Text>
          {examplesLoading ? (
            <ActivityIndicator style={{ marginVertical: 16 }} />
          ) : examples.length > 0 ? (
            <>
              {examples.map((ex, i) => (
                <Pressable key={i}
                  style={[styles.example, { borderColor: theme.colors.outlineVariant }]}>
                  <View style={styles.exampleHeader}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
                        {ex.kanji ? (
                          <Text variant="titleMedium" style={{ marginRight: 8 }}>{ex.kanji}</Text>
                        ) : null}
                        <Text variant="titleMedium" style={{ color: theme.colors.primary }}>
                          {ex.kana}
                        </Text>
                      </View>
                      {ex.romaji || ex.transcription ? (
                        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                          {ex.romaji || ''}
                          {ex.romaji && ex.transcription ? ' · ' : ''}
                          {ex.transcription || ''}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.speakButtons}>
                      <IconButton icon="volume-high" size={18}
                        onPress={() => speakExample(ex.kana, 'system')} />
                      <IconButton icon="tortoise" size={18}
                        onPress={() => speakExample(ex.kana, 'slow')} />
                      <IconButton icon="account-voice" size={18}
                        onPress={() => speakExample(ex.kana, 'voicevox')}
                        disabled={voicevoxDisabled} loading={voicevoxLoading} />
                    </View>
                  </View>
                  <Text variant="bodySmall"
                    style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
                    {ex.russian}
                  </Text>
                  {ex.pitch ? (
                    <Text variant="bodySmall"
                      style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
                      Тон: {ex.pitch.split('').join('-')} (H — высокий, L — низкий)
                    </Text>
                  ) : null}
                </Pressable>
              ))}
              <Button icon="book-search" mode="outlined"
                onPress={goToDictionary} style={styles.dictButton}>
                Больше в словаре
              </Button>
            </>
          ) : (
            <Text style={{ color: theme.colors.onSurfaceVariant }}>
              Примеры для этого символа не найдены.
            </Text>
          )}
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, {
        backgroundColor: theme.colors.elevation?.level2 || theme.colors.surface,
        borderTopColor: theme.colors.outlineVariant,
        paddingBottom: insets.bottom + 8,
      }]}>
        {idx > 0 ? (
          <Button onPress={goPrev} mode="outlined" style={styles.navButton}>← Назад</Button>
        ) : <View style={styles.navButton} />}
        {isLast ? (
          <Button onPress={finish} mode="contained" icon="check" style={styles.navButton}>
            Завершить
          </Button>
        ) : (
          <Button onPress={goNext} mode="contained" style={styles.navButton}>
            Далее →
          </Button>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  progressTop: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  progressBar: { marginTop: 8, borderRadius: 4 },
  content: { padding: 16 },
  charContainer: { alignItems: 'center', marginBottom: 16 },
  bigChar: { fontSize: 120, lineHeight: 140 },
  actionRow: { flexDirection: 'row', gap: 6, marginBottom: 4 },
  actionButton: { flex: 1, borderRadius: 10 },
  buttonContent: { paddingHorizontal: 4 },
  buttonLabel: { fontSize: 11, marginLeft: 4, marginRight: 2 },
  practiceButton: { marginTop: 12, marginBottom: 8 },
  subheading: { marginBottom: 8, marginTop: 16, color: '#888' },
  svgContainer: { alignItems: 'center', marginTop: 8 },
  playButton: { marginTop: 12 },
  example: { padding: 12, borderRadius: 8, borderWidth: 1, marginBottom: 8 },
  exampleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  speakButtons: { flexDirection: 'row' },
  dictButton: { marginTop: 8 },
  bottomBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', gap: 12,
    paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1,
  },
  navButton: { flex: 1 },
});