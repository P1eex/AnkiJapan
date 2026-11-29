// app/writing-quiz.jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, useMemo } from 'react';
import { View, ScrollView, StyleSheet, PanResponder, Dimensions, Pressable } from 'react-native';
import { Appbar, Text, Button, useTheme, ActivityIndicator, ProgressBar, IconButton } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Line, G } from 'react-native-svg';
import { NitroDigitalInk } from '@nitro-mlkit/digital-ink';
import { getDb } from '../src/db';
import { STROKES_BY_CHAR } from '../src/data/kanaStrokes';
import { getTranscription } from '../src/utils/transliterate';
import { startSession, finishSession, recordAttempt } from '../src/stats';

const CANVAS_SIZE = Math.min(Dimensions.get('window').width - 48, 320);
const VIEWBOX = 1024;
const SCALE = VIEWBOX / CANVAS_SIZE;
const TEMPLATE_STROKE_WIDTH = 18;
const USER_STROKE_WIDTH = 22;
const LANG = 'ja';
const DEFAULT_LIMIT = 10;

// ========== Yoon helpers ==========
const SMALL_KANA = new Set(['\u3083','\u3085','\u3087','\u30A3','\u30E5','\u30E7','\u3041','\u3043','\u3045','\u3047','\u3049','\u30A1','\u30A3','\u30A5','\u30A7','\u30A9','\u308E','\u30EE','\u3095','\u3096','\u30F5','\u30F6','\u3063','\u30C3']);
const isSmall = (c) => SMALL_KANA.has(c);

const TO_SMALL = {
  '\u3042':'\u3041','\u3044':'\u3043','\u3046':'\u3045','\u3048':'\u3047','\u304A':'\u3049',
  '\u3084':'\u3083','\u3086':'\u3085','\u3088':'\u3087','\u308F':'\u308E',
  '\u3064':'\u3063','\u304B':'\u3095','\u3051':'\u3096',
  '\u30A2':'\u30A1','\u30A4':'\u30A3','\u30A6':'\u30A5','\u30A8':'\u30A7','\u30AA':'\u30A9',
  '\u30E4':'\u30E3','\u30E6':'\u30E5','\u30E8':'\u30E7','\u30EF':'\u30EE',
  '\u30C4':'\u30C3','\u30AB':'\u30F5','\u30B1':'\u30F6',
};
const TO_LARGE = Object.fromEntries(Object.entries(TO_SMALL).map(([k, v]) => [v, k]));
const toSmallKana = (c) => TO_SMALL[c] || c;
const toLargeKana = (c) => TO_LARGE[c] || c;
const toggleSize = (c) => isSmall(c) ? toLargeKana(c) : toSmallKana(c);

function strokeToPath(stroke) {
  if (!stroke || stroke.length < 2) return '';
  return stroke.reduce((acc, point, i) => {
    const x = point.x * SCALE;
    const y = point.y * SCALE;
    if (i === 0) return `M ${x} ${y}`;
    return `${acc} L ${x} ${y}`;
  }, '');
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ========== YoonWrite ==========
function YoonWrite({ char, theme, onDone, checking, setChecking }) {
  const targetChars = useMemo(() => Array.from(char), [char]);
  const [chunks, setChunks] = useState([]);
  const [currentStrokes, setCurrentStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [showOverlay, setShowOverlay] = useState(false);

  const currentStrokeRef = useRef(null);

  const currentPos = editingIndex !== null ? editingIndex : chunks.length;
  const expectedChar = targetChars[currentPos] || null;
  const expectedSmall = expectedChar ? isSmall(expectedChar) : false;

  // Эталон всех символов слога — показывается только после проверки
  const allRefStrokes = useMemo(() => {
    const out = [];
    targetChars.forEach((c) => {
      const s = STROKES_BY_CHAR[c]?.strokes || [];
      const isSm = isSmall(c);
      const transform = isSm ? `translate(${VIEWBOX * 0.65} ${VIEWBOX * 0.55}) scale(0.35)` : null;
      out.push({ strokes: s, transform, char: c });
    });
    return out;
  }, [targetChars]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !checking && !showOverlay,
      onMoveShouldSetPanResponder: () => !checking && !showOverlay,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        currentStrokeRef.current = [{ x: locationX, y: locationY }];
        setCurrentStroke(currentStrokeRef.current);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        if (currentStrokeRef.current) {
          currentStrokeRef.current = [...currentStrokeRef.current, { x: locationX, y: locationY }];
          setCurrentStroke(currentStrokeRef.current);
        }
      },
      onPanResponderRelease: () => {
        const finished = currentStrokeRef.current;
        if (finished && finished.length > 1) {
          setCurrentStrokes(prev => [...prev, finished]);
        }
        currentStrokeRef.current = null;
        setCurrentStroke(null);
      },
    })
  ).current;

  // Полный сброс: chunks + текущие штрихи
  const resetAll = () => {
    setChunks([]);
    setCurrentStrokes([]);
    setCurrentStroke(null);
    currentStrokeRef.current = null;
    setEditingIndex(null);
    setShowOverlay(false);
  };

  // Очистить только текущий канвас (штрихи текущего символа)
  const clearCurrent = () => {
    setCurrentStrokes([]);
    setCurrentStroke(null);
    currentStrokeRef.current = null;
  };

  const addChunk = async () => {
    if (currentStrokes.length === 0) return;
    setChecking(true);
    try {
      const downloaded = await NitroDigitalInk.isModelDownloaded(LANG);
      if (!downloaded) await NitroDigitalInk.downloadModel(LANG);
      const inkStrokes = currentStrokes.map(s => ({
        points: s.map((p, i) => ({ x: p.x, y: p.y, t: i * 16 })),
      }));
      const candidates = await NitroDigitalInk.recognize(inkStrokes, LANG);
      let recognized = (candidates || [])[0]?.text || '?';
      if (expectedSmall) recognized = toSmallKana(recognized);
      const chunk = { strokes: currentStrokes, recognized };
      if (editingIndex !== null) {
        setChunks(prev => prev.map((c, i) => (i === editingIndex ? chunk : c)));
        setEditingIndex(null);
      } else {
        setChunks(prev => [...prev, chunk]);
      }
      clearCurrent();
    } catch {
      // штрихи остаются
    } finally {
      setChecking(false);
    }
  };

  const removeChunk = (i) => {
    setChunks(prev => prev.filter((_, k) => k !== i));
    if (editingIndex === i) { setEditingIndex(null); clearCurrent(); }
    setShowOverlay(false);
  };

  const editChunk = (i) => {
    const chunk = chunks[i];
    if (!chunk) return;
    setEditingIndex(i);
    setCurrentStrokes(chunk.strokes);
    setCurrentStroke(null);
    setChunks(prev => prev.filter((_, k) => k !== i));
    setShowOverlay(false);
  };

  const toggleChunkSize = (i) => {
    setChunks(prev => prev.map((c, k) => k === i ? { ...c, recognized: toggleSize(c.recognized) } : c));
    setShowOverlay(false);
  };

  const check = () => {
    if (chunks.length === 0) return;
    const joined = chunks.map(c => c.recognized).join('');
    const success = joined === char;
    setShowOverlay(true);
    onDone({ success, recognized: joined });
  };

  const allDone = chunks.length === targetChars.length && currentStrokes.length === 0 && !currentStroke;

  return (
    <View style={{ alignItems: 'center', width: '100%' }}>
      {chunks.length > 0 ? (
        <View style={yoonStyles.charsRow}>
          {chunks.map((chunk, i) => (
            <View key={i} style={yoonStyles.charTileWrap}>
              <Pressable onPress={() => editChunk(i)}>
                <View style={[
                  yoonStyles.charTile,
                  isSmall(chunk.recognized) ? yoonStyles.charTileSmall : null,
                  { borderColor: theme.colors.outlineVariant, backgroundColor: theme.colors.surfaceVariant },
                ]}>
                  <Text style={[
                    yoonStyles.charTileText,
                    isSmall(chunk.recognized) ? yoonStyles.charTileTextSmall : null,
                    { color: theme.colors.onSurface },
                  ]}>{chunk.recognized}</Text>
                </View>
              </Pressable>
              <IconButton icon="close-circle" size={16} onPress={() => removeChunk(i)} style={yoonStyles.charTileRemove} />
              <IconButton icon="swap-vertical" size={16} onPress={() => toggleChunkSize(i)} style={yoonStyles.charToggleSize} />
            </View>
          ))}
        </View>
      ) : null}

      <View style={[styles.canvasWrapper, { borderColor: theme.colors.outlineVariant, width: CANVAS_SIZE, height: CANVAS_SIZE }]}>
        <Svg width={CANVAS_SIZE} height={CANVAS_SIZE} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
          <Line x1={VIEWBOX/2} y1={0} x2={VIEWBOX/2} y2={VIEWBOX} stroke={theme.colors.outlineVariant} strokeWidth={2} opacity={0.35} />
          <Line x1={0} y1={VIEWBOX/2} x2={VIEWBOX} y2={VIEWBOX/2} stroke={theme.colors.outlineVariant} strokeWidth={2} opacity={0.35} />

          {/* Эталон всех символов слога — ТОЛЬКО после проверки */}
          {showOverlay && allRefStrokes.map((ref, idx) => (
            <G key={`allref-${idx}`} transform={ref.transform || undefined}>
              {ref.strokes.map((s, i) => (
                <Path key={`ref-${idx}-${i}`} d={s.value} fill="none" stroke={theme.colors.onSurface}
                  strokeWidth={TEMPLATE_STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" opacity={0.55} />
              ))}
            </G>
          ))}

          {/* Готовые штрихи текущего символа */}
          {currentStrokes.map((stroke, i) => (
            <Path key={`u-${i}`} d={strokeToPath(stroke)} fill="none" stroke={theme.colors.primary}
              strokeWidth={USER_STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round"
              opacity={showOverlay ? 0.75 : 1} />
          ))}
          {currentStroke && (
            <Path d={strokeToPath(currentStroke)} fill="none" stroke={theme.colors.primary}
              strokeWidth={USER_STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
          )}
        </Svg>
        <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers} />
      </View>

      {showOverlay && (
        <Button icon="eye-off" mode="text" onPress={() => setShowOverlay(false)} style={styles.templateToggle} contentStyle={styles.templateToggleContent}>
          Скрыть сравнение
        </Button>
      )}

      {!showOverlay ? (
        <View style={{ width: '100%' }}>
          <View style={styles.actions}>
            <Button mode="outlined" onPress={resetAll} style={styles.actionBtn}
              disabled={checking || (chunks.length === 0 && currentStrokes.length === 0)}>
              Очистить всё
            </Button>
            <Button mode="outlined" onPress={clearCurrent} style={styles.actionBtn}
              disabled={currentStrokes.length === 0 || checking}>
              Очистить
            </Button>
          </View>
          <Button mode="contained-tonal" onPress={addChunk} loading={checking}
            disabled={currentStrokes.length === 0 || checking || !expectedChar} style={{ marginTop: 8, width: '100%' }}>
            {editingIndex !== null ? 'Сохранить символ' : 'Добавить символ'}
          </Button>
          <Button mode="contained" icon="check" onPress={check}
            disabled={!allDone || checking} style={{ marginTop: 8, width: '100%' }}>
            Проверить
          </Button>
        </View>
      ) : null}
    </View>
  );
}

// ========== Основной экран ==========
export default function WritingQuizScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { type, ids, limit } = useLocalSearchParams();
  const questionLimit = limit === 'all' ? Infinity : DEFAULT_LIMIT;

  const [pool, setPool] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [finished, setFinished] = useState(false);
  const [results, setResults] = useState([]);

  const [userStrokes, setUserStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState(null);
  const [showOverlay, setShowOverlay] = useState(false);
  const [checking, setChecking] = useState(false);
  const [modelStatus, setModelStatus] = useState('unknown');

  const currentStrokeRef = useRef(null);
  const sessionIdRef = useRef(null);
  const questionStartedAtRef = useRef(null);
  const finishedSessionRef = useRef(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const db = await getDb();
      let symbols = [];
      if (ids) {
        const idArray = String(ids).split(',').filter(Boolean);
        if (idArray.length > 0) {
          const placeholders = idArray.map(() => '?').join(',');
          symbols = await db.getAllAsync(
            `SELECT * FROM kana WHERE id IN (${placeholders})`,
            idArray
          );
        }
      } else if (type) {
        symbols = await db.getAllAsync(
          'SELECT * FROM kana WHERE type = ? ORDER BY rowid',
          [type]
        );
      } else {
        symbols = await db.getAllAsync('SELECT * FROM kana ORDER BY rowid');
      }
      const shuffled = shuffle(symbols).slice(0, questionLimit);
      setPool(shuffled);
      setResults(new Array(shuffled.length).fill(null));
      if (shuffled.length > 0) {
        sessionIdRef.current = await startSession('writing-quiz', {
          type: type || null,
          ids: ids || null,
          limit: limit || null,
          size: shuffled.length,
        });
        questionStartedAtRef.current = Date.now();
      } else {
        sessionIdRef.current = null;
      }
      setLoading(false);
    })();
  }, [type, ids, limit, questionLimit]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setModelStatus('downloading');
        const downloaded = await NitroDigitalInk.isModelDownloaded(LANG);
        if (!downloaded) await NitroDigitalInk.downloadModel(LANG);
        if (!cancelled) setModelStatus('ready');
      } catch {
        if (!cancelled) setModelStatus('error');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const point = { x: locationX, y: locationY };
        currentStrokeRef.current = [point];
        setCurrentStroke([point]);
        if (showOverlay) setShowOverlay(false);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const point = { x: locationX, y: locationY };
        if (currentStrokeRef.current) {
          currentStrokeRef.current = [...currentStrokeRef.current, point];
          setCurrentStroke(currentStrokeRef.current);
        }
      },
      onPanResponderRelease: () => {
        const done = currentStrokeRef.current;
        if (done && done.length > 1) {
          setUserStrokes(prev => [...prev, done]);
        }
        currentStrokeRef.current = null;
        setCurrentStroke(null);
      },
    })
  ).current;

  const current = pool[currentIdx];
  const currentResult = results[currentIdx];
  const checked = currentResult !== null;
  const referenceStrokes = current ? STROKES_BY_CHAR[current.char]?.strokes || [] : [];

  const isYoon = current && Array.from(current.char).length > 1;

  const clearCanvasOnly = () => {
    setUserStrokes([]);
    setCurrentStroke(null);
    currentStrokeRef.current = null;
    setShowOverlay(false);
  };

  const retryCurrent = () => {
    clearCanvasOnly();
    setResults(prev => {
      const next = [...prev];
      next[currentIdx] = null;
      return next;
    });
    questionStartedAtRef.current = Date.now();
  };

  const check = async () => {
    if (!current || userStrokes.length === 0 || checked) return;
    setShowOverlay(true);
    setChecking(true);
    const durationMs = Date.now() - (questionStartedAtRef.current || Date.now());
    try {
      const downloaded = await NitroDigitalInk.isModelDownloaded(LANG);
      if (!downloaded) await NitroDigitalInk.downloadModel(LANG);
      const inkStrokes = userStrokes.map((stroke) => ({
        points: stroke.map((p, i) => ({ x: p.x, y: p.y, t: i * 16 })),
      }));
      const candidates = await NitroDigitalInk.recognize(inkStrokes, LANG);
      const texts = (candidates || []).map((c) => c.text);
      const topIndex = texts.indexOf(current.char);
      let level;
      if (topIndex === 0) level = 'excellent';
      else if (topIndex > 0 && topIndex <= 2) level = 'close';
      else level = 'bad';
      setResults(prev => {
        const next = [...prev];
        next[currentIdx] = level;
        return next;
      });
      recordAttempt({
        sessionId: sessionIdRef.current,
        kanaId: current.id,
        kanaChar: current.char,
        kind: 'writing',
        result: level,
        durationMs,
        recognized: texts[0] || null,
      });
    } catch {
      setResults(prev => {
        const next = [...prev];
        next[currentIdx] = 'error';
        return next;
      });
      recordAttempt({
        sessionId: sessionIdRef.current,
        kanaId: current.id,
        kanaChar: current.char,
        kind: 'writing',
        result: 'error',
        durationMs,
        recognized: null,
      });
    } finally {
      setChecking(false);
    }
  };

  const onYoonDone = ({ success, recognized }) => {
    const level = success ? 'excellent' : 'bad';
    setResults(prev => {
      const next = [...prev];
      next[currentIdx] = level;
      return next;
    });
    const durationMs = Date.now() - (questionStartedAtRef.current || Date.now());
    recordAttempt({
      sessionId: sessionIdRef.current,
      kanaId: current.id,
      kanaChar: current.char,
      kind: 'writing',
      result: level,
      durationMs,
      recognized: recognized || null,
    });
  };

  const goNext = () => {
    if (currentIdx + 1 >= pool.length) {
      setFinished(true);
    } else {
      setCurrentIdx(i => i + 1);
      clearCanvasOnly();
      questionStartedAtRef.current = Date.now();
    }
  };

  const restart = async () => {
    const shuffled = shuffle(pool);
    setPool(shuffled);
    setResults(new Array(shuffled.length).fill(null));
    setCurrentIdx(0);
    clearCanvasOnly();
    setFinished(false);
    finishedSessionRef.current = false;
    sessionIdRef.current = await startSession('writing-quiz', {
      type: type || null,
      ids: ids || null,
      limit: limit || null,
      size: shuffled.length,
      restart: true,
    });
    questionStartedAtRef.current = Date.now();
  };

  useEffect(() => {
    if (!finished || finishedSessionRef.current) return;
    finishedSessionRef.current = true;
    const excellent = results.filter(r => r === 'excellent').length;
    const close = results.filter(r => r === 'close').length;
    const bad = results.filter(r => r === 'bad').length;
    const errors = results.filter(r => r === 'error').length;
    finishSession(sessionIdRef.current, {
      total: results.length,
      good: excellent + close,
      excellent,
      close,
      bad,
      errors,
    });
  }, [finished, results]);

  if (loading) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={() => router.back()} />
          <Appbar.Content title="Тест написания" />
        </Appbar.Header>
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  if (pool.length === 0) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={() => router.back()} />
          <Appbar.Content title="Тест написания" />
        </Appbar.Header>
        <Text style={{ padding: 16 }}>Не выбрано ни одного символа.</Text>
      </View>
    );
  }

  if (finished) {
    const excellent = results.filter(r => r === 'excellent').length;
    const close = results.filter(r => r === 'close').length;
    const bad = results.filter(r => r === 'bad').length;
    const errors = results.filter(r => r === 'error').length;
    const total = results.length;
    const goodScore = excellent + close;

    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={() => router.back()} />
          <Appbar.Content title="Результат" />
        </Appbar.Header>
        <View style={styles.finishedBox}>
          <Text variant="displaySmall" style={{ color: theme.colors.primary }}>
            {goodScore} / {total}
          </Text>
          <Text variant="bodyMedium" style={styles.resultSub}>
            {goodScore === total
              ? 'Идеально! Все символы написаны верно.'
              : goodScore >= total * 0.7
              ? 'Хороший результат!'
              : 'Есть над чем поработать.'}
          </Text>
          <View style={styles.breakdown}>
            <Text style={[styles.breakLine, { color: '#4caf50' }]}>
              ✅ Отлично: {excellent}
            </Text>
            <Text style={[styles.breakLine, { color: '#ff9800' }]}>
              ⚠️ Похоже, но неточно: {close}
            </Text>
            <Text style={[styles.breakLine, { color: '#f44336' }]}>
              ❌ Неточно: {bad}
            </Text>
            {errors > 0 && (
              <Text style={[styles.breakLine, { color: theme.colors.error }]}>
                Ошибок распознавания: {errors}
              </Text>
            )}
          </View>
          <Button
            mode="contained"
            icon="refresh"
            onPress={restart}
            style={styles.finishedBtn}
          >
            Ещё раз
          </Button>
          <Button
            mode="outlined"
            onPress={() => router.back()}
            style={styles.finishedBtn}
          >
            Закрыть
          </Button>
        </View>
      </View>
    );
  }

  const isLast = currentIdx + 1 >= pool.length;
  const transcription = current ? getTranscription(current) : '';

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Тест написания" />
      </Appbar.Header>

      <View style={styles.progressTop}>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {currentIdx + 1} из {pool.length}
        </Text>
        <ProgressBar
          progress={(currentIdx + (checked ? 1 : 0)) / pool.length}
          style={styles.progressBar}
        />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="titleLarge" style={{ textAlign: 'center', marginBottom: 4 }}>
          Напишите: {current.romaji}
        </Text>
        <Text
          variant="titleMedium"
          style={{
            textAlign: 'center',
            color: theme.colors.onSurfaceVariant,
            marginBottom: 12,
          }}
        >
          {transcription}
        </Text>

        {modelStatus === 'downloading' && (
          <Text variant="bodySmall" style={{ color: theme.colors.primary, marginBottom: 4 }}>
            Загрузка модели распознавания…
          </Text>
        )}
        {modelStatus === 'error' && (
          <Text variant="bodySmall" style={{ color: theme.colors.error, marginBottom: 4 }}>
            Модель распознавания недоступна. Проверьте интернет.
          </Text>
        )}

        {/* === Ветка для мягких слогов === */}
        {isYoon ? (
          <YoonWrite
            key={`${current.char}-${currentIdx}`}
            char={current.char}
            theme={theme}
            onDone={onYoonDone}
            checking={checking}
            setChecking={setChecking}
          />
        ) : (
          /* === Одиночный символ (без изменений) === */
          <>
            <View
              style={[
                styles.canvasWrapper,
                {
                  borderColor: theme.colors.outlineVariant,
                  width: CANVAS_SIZE,
                  height: CANVAS_SIZE,
                },
              ]}
            >
              <Svg
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}
              >
                <Line x1={VIEWBOX / 2} y1={0} x2={VIEWBOX / 2} y2={VIEWBOX} stroke={theme.colors.outlineVariant} strokeWidth={2} opacity={0.35} />
                <Line x1={0} y1={VIEWBOX / 2} x2={VIEWBOX} y2={VIEWBOX / 2} stroke={theme.colors.outlineVariant} strokeWidth={2} opacity={0.35} />

                {showOverlay &&
                  referenceStrokes.map((s, i) => (
                    <Path
                      key={`ref-${i}`}
                      d={s.value}
                      fill="none"
                      stroke={theme.colors.onSurface}
                      strokeWidth={TEMPLATE_STROKE_WIDTH}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.55}
                    />
                  ))}
                {userStrokes.map((stroke, i) => (
                  <Path
                    key={`user-${i}`}
                    d={strokeToPath(stroke)}
                    fill="none"
                    stroke={theme.colors.primary}
                    strokeWidth={USER_STROKE_WIDTH}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={showOverlay ? 0.75 : 1}
                  />
                ))}
                {currentStroke && (
                  <Path
                    d={strokeToPath(currentStroke)}
                    fill="none"
                    stroke={theme.colors.primary}
                    strokeWidth={USER_STROKE_WIDTH}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </Svg>
              <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers} />
            </View>
          </>
        )}

        {!checked ? (
          <View style={styles.actions}>
            {/* Для yoon кнопки Очистить и Проверить уже внутри YoonWrite */}
            {!isYoon && (
              <>
                <Button
                  mode="outlined"
                  onPress={clearCanvasOnly}
                  style={styles.actionBtn}
                  disabled={userStrokes.length === 0 || checking}
                >
                  Очистить
                </Button>
                <Button
                  mode="contained"
                  onPress={check}
                  loading={checking}
                  disabled={checking || userStrokes.length === 0}
                  style={styles.actionBtn}
                >
                  Проверить
                </Button>
              </>
            )}
          </View>
        ) : (
          <>
            <View style={styles.resultBlock}>
              {currentResult === 'error' ? (
                <Text style={{ color: theme.colors.error, textAlign: 'center' }}>
                  Не удалось распознать. Попробуйте ещё раз или сравните с эталоном.
                </Text>
              ) : (
                <Text
                  variant="titleLarge"
                  style={{
                    color:
                      currentResult === 'excellent'
                        ? '#4caf50'
                        : currentResult === 'close'
                        ? '#ff9800'
                        : '#f44336',
                    textAlign: 'center',
                  }}
                >
                  {currentResult === 'excellent'
                    ? '✅ Отлично!'
                    : currentResult === 'close'
                    ? '⚠️ Похоже, но неточно'
                    : '❌ Неточно'}
                </Text>
              )}
              <Text
                variant="bodySmall"
                style={{
                  color: theme.colors.onSurfaceVariant,
                  textAlign: 'center',
                  marginTop: 6,
                }}
              >
                {isYoon
                  ? 'Сравните ваш слог с эталоном выше.'
                  : 'Ваш рисунок (синий) и эталон (серый) — сравните форму.'}
              </Text>
            </View>

            <View style={styles.actions}>
              <Button
                mode="outlined"
                onPress={retryCurrent}
                style={styles.actionBtn}
              >
                Заново
              </Button>
              <Button
                mode="contained"
                onPress={goNext}
                style={styles.actionBtn}
              >
                {isLast ? 'Показать результат' : 'Дальше →'}
              </Button>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  progressTop: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  progressBar: { marginTop: 8, borderRadius: 4 },
  content: { padding: 16, alignItems: 'center' },
  canvasWrapper: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#ffffff',
    position: 'relative',
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    width: '100%',
  },
  actionBtn: { flex: 1 },
  resultBlock: {
    marginTop: 16,
    alignItems: 'center',
    width: '100%',
  },
  finishedBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  resultSub: {
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  breakdown: {
    alignSelf: 'stretch',
    marginBottom: 24,
    paddingHorizontal: 16,
    gap: 6,
  },
  breakLine: {
    fontSize: 16,
    textAlign: 'center',
  },
  finishedBtn: {
    alignSelf: 'stretch',
    marginTop: 8,
  },
  templateToggle: { marginTop: 12 },
  templateToggleContent: { flexDirection: 'row-reverse' },
});

const yoonStyles = StyleSheet.create({
  charsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginVertical: 12 },
  charTileWrap: { position: 'relative', alignItems: 'center' },
  charTile: { width: 56, height: 56, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  charTileSmall: { width: 40, height: 40 },
  charTileText: { fontSize: 28, fontWeight: '500' },
  charTileTextSmall: { fontSize: 18 },
  charTileRemove: { position: 'absolute', top: -10, right: -10, margin: 0 },
  charToggleSize: { position: 'absolute', bottom: -10, right: -10, margin: 0 },
});