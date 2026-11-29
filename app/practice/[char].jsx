// app/practice/[char].jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, useRef, useEffect, useMemo } from 'react';
import { View, StyleSheet, PanResponder, Dimensions, Pressable } from 'react-native';
import { Appbar, Text, Button, useTheme, IconButton } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, G } from 'react-native-svg';
import { NitroDigitalInk } from '@nitro-mlkit/digital-ink';
import { STROKES_BY_CHAR } from '../../src/data/kanaStrokes';
import { startSession, finishSession, recordAttempt } from '../../src/stats';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DIGITALINK_READY_KEY = '@ankijapan/digitalink_ready_ja';

const CANVAS_SIZE = Math.min(Dimensions.get('window').width - 48, 320);
const VIEWBOX = 1024;
const SCALE = VIEWBOX / CANVAS_SIZE;
const TEMPLATE_STROKE_WIDTH = 18;
const USER_STROKE_WIDTH = 22;
const LANG = 'ja';

const SMALL_KANA = new Set(['\u3083','\u3085','\u3087','\u30A3','\u30E5','\u30E7','\u3041','\u3043','\u3045','\u3047','\u3049','\u30A1','\u30A3','\u30A5','\u30A7','\u30A9','\u308E','\u30EE','\u3095','\u3096','\u30F5','\u30F6','\u3063','\u30C3']);
const isSmall = (c) => SMALL_KANA.has(c);

// Конвертация обычной каны в маленькую и обратно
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

// ============ Тренировка мягкого слога: два символа, второй маленький ============
function YoonPractice({ char }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const targetChars = useMemo(() => Array.from(char), [char]);

  const [chunks, setChunks] = useState([]);
  const [currentStrokes, setCurrentStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [result, setResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [showTemplate, setShowTemplate] = useState(true);
  const [modelStatus, setModelStatus] = useState('unknown');

  const currentStrokeRef = useRef(null);
  const sessionRef = useRef({ id: null, startedAt: Date.now(), level: null });

  useEffect(() => {
    let cancelled = false;
    sessionRef.current = { id: null, startedAt: Date.now(), level: null };
    (async () => {
      const sid = await startSession('practice', { char });
      if (!cancelled) sessionRef.current.id = sid;
    })();
    return () => {
      cancelled = true;
      const { id, level } = sessionRef.current;
      if (!id) return;
      finishSession(id, {
        total: 1,
        good: level === 'excellent' ? 1 : 0,
        errors: level === 'bad' ? 1 : 0,
        meta: { char, level: level || null, yoon: true },
      });
      sessionRef.current.id = null;
    };
  }, [char]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ready = await AsyncStorage.getItem(DIGITALINK_READY_KEY);
        if (ready === 'true') { if (!cancelled) setModelStatus('ready'); return; }
        setModelStatus('downloading');
        const downloaded = await NitroDigitalInk.isModelDownloaded(LANG);
        if (!downloaded) await NitroDigitalInk.downloadModel(LANG);
        if (!cancelled) {
          setModelStatus('ready');
          AsyncStorage.setItem(DIGITALINK_READY_KEY, 'true').catch(() => {});
        }
      } catch {
        if (!cancelled) setModelStatus('error');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const currentPos = editingIndex !== null ? editingIndex : chunks.length;
  const expectedChar = targetChars[currentPos] || null;
  const expectedSmall = expectedChar ? isSmall(expectedChar) : false;
  const refStrokes = expectedChar ? (STROKES_BY_CHAR[expectedChar]?.strokes || []) : [];

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !checking && !result,
      onMoveShouldSetPanResponder: () => !checking && !result,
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
      // Автоматически конвертируем в маленькую форму, если ожидается маленький символ
      if (expectedSmall) {
        recognized = toSmallKana(recognized);
      }
      const chunk = { strokes: currentStrokes, recognized };
      if (editingIndex !== null) {
        setChunks(prev => prev.map((c, i) => (i === editingIndex ? chunk : c)));
        setEditingIndex(null);
      } else {
        setChunks(prev => [...prev, chunk]);
      }
      setCurrentStrokes([]);
      setCurrentStroke(null);
      currentStrokeRef.current = null;
    } catch {
      // штрихи остаются — можно повторить
    } finally {
      setChecking(false);
    }
  };

  const removeChunk = (i) => {
    setChunks(prev => prev.filter((_, k) => k !== i));
    if (editingIndex === i) { setEditingIndex(null); setCurrentStrokes([]); setCurrentStroke(null); }
    setResult(null);
  };

  const editChunk = (i) => {
    const chunk = chunks[i];
    if (!chunk) return;
    setEditingIndex(i);
    setCurrentStrokes(chunk.strokes);
    setCurrentStroke(null);
    setChunks(prev => prev.filter((_, k) => k !== i));
    setResult(null);
  };

  // Ручное переключение размера символа
  const toggleChunkSize = (i) => {
    setChunks(prev => prev.map((c, k) => k === i ? { ...c, recognized: toggleSize(c.recognized) } : c));
    setResult(null);
  };

  const check = () => {
    if (chunks.length === 0) return;
    const joined = chunks.map(c => c.recognized).join('');
    const success = joined === char;
    const level = success ? 'excellent' : 'bad';
    sessionRef.current.level = level;
    setResult({ joined, success });
    recordAttempt({
      sessionId: sessionRef.current.id,
      kanaId: null,
      kanaChar: char,
      kind: 'writing',
      result: level,
      durationMs: Date.now() - sessionRef.current.startedAt,
      recognized: joined,
    });
  };

  const allDone = chunks.length === targetChars.length && currentStrokes.length === 0 && !currentStroke;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title={`Тренировка: ${char}`} />
      </Appbar.Header>

      <View style={styles.content}>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8, textAlign: 'center' }}>
          Напишите слог по символам: сначала обычный, затем маленький
        </Text>

        <View style={yoonStyles.targetRow}>
          {targetChars.map((c, i) => (
            <Text key={i} style={[
              yoonStyles.targetChar,
              { color: theme.colors.onSurfaceVariant },
              isSmall(c) ? yoonStyles.targetCharSmall : null,
            ]}>{c}</Text>
          ))}
        </View>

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

        {modelStatus === 'downloading' && (
          <Text variant="bodySmall" style={{ color: theme.colors.primary, marginBottom: 4 }}>Загрузка модели распознавания...</Text>
        )}
        {modelStatus === 'error' && (
          <Text variant="bodySmall" style={{ color: theme.colors.error, marginBottom: 4 }}>Не удалось загрузить модель. Проверьте интернет.</Text>
        )}

        <View style={[styles.canvasWrapper, { borderColor: theme.colors.outlineVariant, width: CANVAS_SIZE, height: CANVAS_SIZE }]}>
          <Svg width={CANVAS_SIZE} height={CANVAS_SIZE} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
            <Path d={`M ${VIEWBOX / 2} 0 L ${VIEWBOX / 2} ${VIEWBOX}`} stroke={theme.colors.outlineVariant} strokeWidth={2} strokeDasharray="24,18" opacity={0.35} fill="none" />
            <Path d={`M 0 ${VIEWBOX / 2} L ${VIEWBOX} ${VIEWBOX / 2}`} stroke={theme.colors.outlineVariant} strokeWidth={2} strokeDasharray="24,18" opacity={0.35} fill="none" />
            {showTemplate && refStrokes.length > 0 ? (
              <G transform={expectedSmall ? `translate(${VIEWBOX * 0.2} ${VIEWBOX * 0.25}) scale(0.6)` : undefined}>
                {refStrokes.map((s, i) => (
                  <Path key={`ref-${i}`} d={s.value} fill="none"
                    stroke={theme.colors.onSurfaceVariant} strokeWidth={TEMPLATE_STROKE_WIDTH}
                    strokeLinecap="round" strokeLinejoin="round" opacity={0.35} />
                ))}
              </G>
            ) : null}
            {currentStrokes.map((stroke, i) => (
              <Path key={`u-${i}`} d={strokeToPath(stroke)} fill="none"
                stroke={theme.colors.primary} strokeWidth={USER_STROKE_WIDTH}
                strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {currentStroke && (
              <Path d={strokeToPath(currentStroke)} fill="none"
                stroke={theme.colors.primary} strokeWidth={USER_STROKE_WIDTH}
                strokeLinecap="round" strokeLinejoin="round" />
            )}
          </Svg>
          <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers} />
        </View>

        <Button icon={showTemplate ? 'eye-off' : 'eye'} mode="text"
          onPress={() => setShowTemplate(v => !v)} style={styles.templateToggle} contentStyle={styles.templateToggleContent}>
          {showTemplate ? 'Скрыть трафарет' : 'Показать трафарет'}
        </Button>

        {!result ? (
          <>
            <View style={styles.actions}>
              <Button mode="outlined" onPress={clearCurrent} disabled={currentStrokes.length === 0 || checking} style={styles.actionButton}>Очистить</Button>
              <Button mode="contained-tonal" onPress={addChunk} loading={checking}
                disabled={currentStrokes.length === 0 || checking || !expectedChar} style={styles.actionButton}>
                {editingIndex !== null ? 'Сохранить символ' : 'Добавить символ'}
              </Button>
            </View>
            <Button mode="contained" icon="check" onPress={check} disabled={!allDone || checking} style={{ marginTop: 12, width: '100%' }}>
              Проверить
            </Button>
          </>
        ) : (
          <View style={[styles.resultBox, { paddingBottom: insets.bottom + 16 }]}>
            <Text variant="titleLarge" style={{ color: result.success ? '#4caf50' : '#f44336', textAlign: 'center' }}>
              {result.success ? '✅ Отлично!' : '❌ Неточно'}
            </Text>
            <Text variant="bodyMedium" style={{ marginTop: 6, textAlign: 'center' }}>Вы написали: {result.joined || '—'}</Text>
            {!result.success ? (
              <Button mode="outlined" icon="refresh" onPress={() => { setResult(null); setChunks([]); setCurrentStrokes([]); setCurrentStroke(null); setEditingIndex(null); }} style={{ marginTop: 12 }}>
                Попробовать ещё раз
              </Button>
            ) : (
              <Button mode="contained-tonal" icon="check" onPress={() => router.back()} style={{ marginTop: 12 }}>Готово</Button>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

// ============ Одиночный символ (без изменений) ============
export default function PracticeScreen() {
  const { char } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const decodedChar = decodeURIComponent(char);

  if (Array.from(decodedChar).length > 1) {
    return <YoonPractice char={decodedChar} />;
  }

  const [userStrokes, setUserStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState(null);
  const [result, setResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [showTemplate, setShowTemplate] = useState(true);
  const [showOverlay, setShowOverlay] = useState(false);
  const [modelStatus, setModelStatus] = useState('unknown');
  const [showGuides, setShowGuides] = useState(true);

  const currentStrokeRef = useRef(null);
  const sessionRef = useRef({ id: null, startedAt: null, level: null });

  useEffect(() => {
    let cancelled = false;
    sessionRef.current = { id: null, startedAt: Date.now(), level: null };
    (async () => {
      const sid = await startSession('practice', { char: decodedChar });
      if (!cancelled) sessionRef.current.id = sid;
    })();
    return () => {
      cancelled = true;
      const { id, level } = sessionRef.current;
      if (!id) return;
      const good = level === 'excellent' || level === 'close' ? 1 : 0;
      finishSession(id, {
        total: 1, good,
        errors: level === 'error' ? 1 : 0,
        meta: { char: decodedChar, level: level || null },
      });
      sessionRef.current.id = null;
    };
  }, [decodedChar]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ready = await AsyncStorage.getItem(DIGITALINK_READY_KEY);
        if (ready === 'true') { if (!cancelled) setModelStatus('ready'); return; }
        setModelStatus('downloading');
        const downloaded = await NitroDigitalInk.isModelDownloaded(LANG);
        if (!downloaded) await NitroDigitalInk.downloadModel(LANG);
        if (!cancelled) {
          setModelStatus('ready');
          AsyncStorage.setItem(DIGITALINK_READY_KEY, 'true').catch(() => {});
        }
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
        const finished = currentStrokeRef.current;
        if (finished && finished.length > 1) setUserStrokes(prev => [...prev, finished]);
        currentStrokeRef.current = null;
        setCurrentStroke(null);
      },
    })
  ).current;

  const clear = () => {
    setUserStrokes([]); setCurrentStroke(null); currentStrokeRef.current = null;
    setResult(null); setShowOverlay(false);
  };

  const check = async () => {
    if (userStrokes.length === 0) return;
    setShowOverlay(true);
    setChecking(true);
    const durationMs = Date.now() - (sessionRef.current.startedAt || Date.now());
    try {
      const downloaded = await NitroDigitalInk.isModelDownloaded(LANG);
      if (!downloaded) await NitroDigitalInk.downloadModel(LANG);
      const inkStrokes = userStrokes.map((stroke) => ({
        points: stroke.map((p, i) => ({ x: p.x, y: p.y, t: i * 16 })),
      }));
      const candidates = await NitroDigitalInk.recognize(inkStrokes, LANG);
      const texts = (candidates || []).map((c) => c.text);
      const topIndex = texts.indexOf(decodedChar);
      let level;
      if (topIndex === 0) level = 'excellent';
      else if (topIndex > 0 && topIndex <= 2) level = 'close';
      else level = 'bad';
      sessionRef.current.level = level;
      setResult({ recognized: texts[0], level, alternatives: texts.slice(1, 4) });
      recordAttempt({
        sessionId: sessionRef.current.id, kanaId: null, kanaChar: decodedChar,
        kind: 'writing', result: level, durationMs, recognized: texts[0] || null,
      });
    } catch {
      sessionRef.current.level = 'error';
      setResult({ error: true });
      recordAttempt({
        sessionId: sessionRef.current.id, kanaId: null, kanaChar: decodedChar,
        kind: 'writing', result: 'error', durationMs, recognized: null,
      });
    } finally {
      setChecking(false);
    }
  };

  const referenceStrokes = STROKES_BY_CHAR[decodedChar]?.strokes || [];
  const templateVisible = showTemplate || showOverlay;
  const guideColor = theme.colors.outlineVariant;
  const guideOpacity = showOverlay ? 0.15 : 0.35;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title={`Тренировка: ${decodedChar}`} />
        <Appbar.Action
          icon={showGuides ? 'grid' : 'grid-off'}
          onPress={() => setShowGuides(v => !v)}
          accessibilityLabel={showGuides ? 'Скрыть направляющие' : 'Показать направляющие'}
        />
      </Appbar.Header>

      <View style={styles.content}>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8, textAlign: 'center' }}>
          {showOverlay
            ? 'Сравните свой рисунок с эталоном (серым)'
            : showTemplate
            ? 'Обведите бледный символ пальцем'
            : 'Трафарет скрыт — попробуйте написать по памяти'}
        </Text>

        {modelStatus === 'downloading' && (
          <Text variant="bodySmall" style={{ color: theme.colors.primary, marginBottom: 4 }}>Загрузка модели распознавания...</Text>
        )}
        {modelStatus === 'error' && (
          <Text variant="bodySmall" style={{ color: theme.colors.error, marginBottom: 4 }}>Не удалось загрузить модель. Проверьте интернет.</Text>
        )}

        <View style={[styles.canvasWrapper, { borderColor: theme.colors.outlineVariant, width: CANVAS_SIZE, height: CANVAS_SIZE }]}>
          <Svg width={CANVAS_SIZE} height={CANVAS_SIZE} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
            {showGuides ? (
              <>
                <Path d={`M ${VIEWBOX / 2} 0 L ${VIEWBOX / 2} ${VIEWBOX}`} stroke={guideColor} strokeWidth={2} strokeDasharray="24,18" opacity={guideOpacity} fill="none" />
                <Path d={`M 0 ${VIEWBOX / 2} L ${VIEWBOX} ${VIEWBOX / 2}`} stroke={guideColor} strokeWidth={2} strokeDasharray="24,18" opacity={guideOpacity} fill="none" />
              </>
            ) : null}
            {templateVisible && referenceStrokes.map((s, i) => (
              <Path key={`ref-${i}`} d={s.value} fill="none"
                stroke={showOverlay ? theme.colors.onSurface : theme.colors.onSurfaceVariant}
                strokeWidth={TEMPLATE_STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round"
                opacity={showOverlay ? 0.55 : 0.35} />
            ))}
            {userStrokes.map((stroke, i) => (
              <Path key={`user-${i}`} d={strokeToPath(stroke)} fill="none"
                stroke={theme.colors.primary} strokeWidth={USER_STROKE_WIDTH}
                strokeLinecap="round" strokeLinejoin="round" opacity={showOverlay ? 0.75 : 1} />
            ))}
            {currentStroke && (
              <Path d={strokeToPath(currentStroke)} fill="none"
                stroke={theme.colors.primary} strokeWidth={USER_STROKE_WIDTH}
                strokeLinecap="round" strokeLinejoin="round" />
            )}
          </Svg>
          <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers} />
        </View>

        {!showOverlay && (
          <Button icon={showTemplate ? 'eye-off' : 'eye'} mode="text"
            onPress={() => setShowTemplate(v => !v)} style={styles.templateToggle} contentStyle={styles.templateToggleContent}>
            {showTemplate ? 'Скрыть трафарет' : 'Показать трафарет'}
          </Button>
        )}
        {showOverlay && (
          <Button icon="eye-off" mode="text" onPress={() => setShowOverlay(false)} style={styles.templateToggle} contentStyle={styles.templateToggleContent}>
            Скрыть сравнение
          </Button>
        )}

        <View style={styles.actions}>
          <Button mode="outlined" onPress={clear} style={styles.actionButton}>Очистить</Button>
          <Button mode="contained" onPress={check} loading={checking} disabled={checking || userStrokes.length === 0} style={styles.actionButton}>Проверить</Button>
        </View>

        {result && (
          <View style={[styles.resultBox, { paddingBottom: insets.bottom + 16 }]}>
            {result.error ? (
              <Text style={{ color: theme.colors.error, textAlign: 'center' }}>Не удалось распознать. Попробуйте ещё раз.</Text>
            ) : (
              <>
                <Text variant="titleLarge" style={{
                  color: result.level === 'excellent' ? '#4caf50' : result.level === 'close' ? '#ff9800' : '#f44336',
                  textAlign: 'center',
                }}>
                  {result.level === 'excellent' ? '✅ Отлично!' : result.level === 'close' ? '⚠️ Похоже, но неточно' : '❌ Неточно'}
                </Text>
                <Text variant="bodyMedium" style={{ marginTop: 6, textAlign: 'center' }}>Распознано: {result.recognized || '—'}</Text>
                {result.level === 'close' && (
                  <Text variant="bodySmall" style={{ marginTop: 6, textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
                    Ваш символ распознан, но с меньшей уверенностью. Сверьте порядок и направление штрихов с эталоном.
                  </Text>
                )}
                {result.level === 'bad' && result.alternatives?.length > 0 && (
                  <Text variant="bodySmall" style={{ marginTop: 6, textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
                    Другие варианты: {result.alternatives.join(', ')}
                  </Text>
                )}
              </>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flex: 1, alignItems: 'center', padding: 16 },
  canvasWrapper: { borderRadius: 12, borderWidth: 1, overflow: 'hidden', backgroundColor: '#ffffff', position: 'relative' },
  templateToggle: { marginTop: 12 },
  templateToggleContent: { flexDirection: 'row-reverse' },
  actions: { flexDirection: 'row', gap: 12, marginTop: 16, width: '100%' },
  actionButton: { flex: 1 },
  resultBox: { marginTop: 24, alignItems: 'center', width: '100%' },
});

const yoonStyles = StyleSheet.create({
  targetRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', marginBottom: 8 },
  targetChar: { fontSize: 40, lineHeight: 48, fontWeight: '600' },
  targetCharSmall: { fontSize: 24, lineHeight: 30 },
  charsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginVertical: 12 },
  charTileWrap: { position: 'relative', alignItems: 'center' },
  charTile: { width: 56, height: 56, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  charTileSmall: { width: 40, height: 40 },
  charTileText: { fontSize: 28, fontWeight: '500' },
  charTileTextSmall: { fontSize: 18 },
  charTileRemove: { position: 'absolute', top: -10, right: -10, margin: 0 },
  charToggleSize: { position: 'absolute', bottom: -10, right: -10, margin: 0 },
});