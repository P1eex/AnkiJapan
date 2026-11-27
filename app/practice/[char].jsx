// app/practice/[char].jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, useRef, useEffect } from 'react';
import { View, StyleSheet, PanResponder, Dimensions } from 'react-native';
import { Appbar, Text, Button, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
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

function strokeToPath(stroke) {
  if (!stroke || stroke.length < 2) return '';
  return stroke.reduce((acc, point, i) => {
    const x = point.x * SCALE;
    const y = point.y * SCALE;
    if (i === 0) return `M ${x} ${y}`;
    return `${acc} L ${x} ${y}`;
  }, '');
}

export default function PracticeScreen() {
  const { char } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const decodedChar = decodeURIComponent(char);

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
        total: 1,
        good,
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
        if (ready === 'true') {
          if (!cancelled) setModelStatus('ready');
          return;
        }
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
        if (finished && finished.length > 1) {
          setUserStrokes(prev => [...prev, finished]);
        }
        currentStrokeRef.current = null;
        setCurrentStroke(null);
      },
    })
  ).current;

  const clear = () => {
    setUserStrokes([]);
    setCurrentStroke(null);
    currentStrokeRef.current = null;
    setResult(null);
    setShowOverlay(false);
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
      setResult({
        recognized: texts[0],
        level,
        alternatives: texts.slice(1, 4),
      });

      recordAttempt({
        sessionId: sessionRef.current.id,
        kanaId: null,
        kanaChar: decodedChar,
        kind: 'writing',
        result: level,
        durationMs,
        recognized: texts[0] || null,
      });
    } catch {
      sessionRef.current.level = 'error';
      setResult({ error: true });
      recordAttempt({
        sessionId: sessionRef.current.id,
        kanaId: null,
        kanaChar: decodedChar,
        kind: 'writing',
        result: 'error',
        durationMs,
        recognized: null,
      });
    } finally {
      setChecking(false);
    }
  };

  const referenceStrokes = STROKES_BY_CHAR[decodedChar]?.strokes || [];
  const templateVisible = showTemplate || showOverlay;

  // Цвет и прозрачность направляющих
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
        <Text variant="bodyMedium"
          style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8, textAlign: 'center' }}>
          {showOverlay
            ? 'Сравните свой рисунок с эталоном (серым)'
            : showTemplate
            ? 'Обведите бледный символ пальцем'
            : 'Трафарет скрыт — попробуйте написать по памяти'}
        </Text>

        {modelStatus === 'downloading' && (
          <Text variant="bodySmall" style={{ color: theme.colors.primary, marginBottom: 4 }}>
            Загрузка модели распознавания...
          </Text>
        )}
        {modelStatus === 'error' && (
          <Text variant="bodySmall" style={{ color: theme.colors.error, marginBottom: 4 }}>
            Не удалось загрузить модель. Проверьте интернет.
          </Text>
        )}

        <View style={[styles.canvasWrapper, {
          borderColor: theme.colors.outlineVariant,
          width: CANVAS_SIZE, height: CANVAS_SIZE,
        }]}>
          <Svg width={CANVAS_SIZE} height={CANVAS_SIZE} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
            {/* Направляющие: центр по вертикали и горизонтали */}
            {showGuides ? (
              <>
                <Path
                  d={`M ${VIEWBOX / 2} 0 L ${VIEWBOX / 2} ${VIEWBOX}`}
                  stroke={guideColor}
                  strokeWidth={2}
                  strokeDasharray="24,18"
                  opacity={guideOpacity}
                  fill="none"
                />
                <Path
                  d={`M 0 ${VIEWBOX / 2} L ${VIEWBOX} ${VIEWBOX / 2}`}
                  stroke={guideColor}
                  strokeWidth={2}
                  strokeDasharray="24,18"
                  opacity={guideOpacity}
                  fill="none"
                />
              </>
            ) : null}

            {templateVisible && referenceStrokes.map((s, i) => (
              <Path key={`ref-${i}`} d={s.value} fill="none"
                stroke={showOverlay ? theme.colors.onSurface : theme.colors.onSurfaceVariant}
                strokeWidth={TEMPLATE_STROKE_WIDTH}
                strokeLinecap="round" strokeLinejoin="round"
                opacity={showOverlay ? 0.55 : 0.35} />
            ))}
            {userStrokes.map((stroke, i) => (
              <Path key={`user-${i}`} d={strokeToPath(stroke)} fill="none"
                stroke={theme.colors.primary} strokeWidth={USER_STROKE_WIDTH}
                strokeLinecap="round" strokeLinejoin="round"
                opacity={showOverlay ? 0.75 : 1} />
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
            onPress={() => setShowTemplate(v => !v)}
            style={styles.templateToggle} contentStyle={styles.templateToggleContent}>
            {showTemplate ? 'Скрыть трафарет' : 'Показать трафарет'}
          </Button>
        )}

        {showOverlay && (
          <Button icon="eye-off" mode="text"
            onPress={() => setShowOverlay(false)}
            style={styles.templateToggle} contentStyle={styles.templateToggleContent}>
            Скрыть сравнение
          </Button>
        )}

        <View style={styles.actions}>
          <Button mode="outlined" onPress={clear} style={styles.actionButton}>
            Очистить
          </Button>
          <Button mode="contained" onPress={check} loading={checking}
            disabled={checking || userStrokes.length === 0}
            style={styles.actionButton}>
            Проверить
          </Button>
        </View>

        {result && (
          <View style={[styles.resultBox, { paddingBottom: insets.bottom + 16 }]}>
            {result.error ? (
              <Text style={{ color: theme.colors.error, textAlign: 'center' }}>
                Не удалось распознать. Попробуйте ещё раз.
              </Text>
            ) : (
              <>
                <Text variant="titleLarge" style={{
                  color:
                    result.level === 'excellent' ? '#4caf50'
                    : result.level === 'close' ? '#ff9800'
                    : '#f44336',
                  textAlign: 'center',
                }}>
                  {result.level === 'excellent'
                    ? '✅ Отлично!'
                    : result.level === 'close'
                    ? '⚠️ Похоже, но неточно'
                    : '❌ Неточно'}
                </Text>
                <Text variant="bodyMedium" style={{ marginTop: 6, textAlign: 'center' }}>
                  Распознано: {result.recognized || '—'}
                </Text>
                {result.level === 'close' && (
                  <Text variant="bodySmall"
                    style={{ marginTop: 6, textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
                    Ваш символ распознан, но с меньшей уверенностью. Сверьте
                    порядок и направление штрихов с эталоном.
                  </Text>
                )}
                {result.level === 'bad' && result.alternatives?.length > 0 && (
                  <Text variant="bodySmall"
                    style={{ marginTop: 6, textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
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
  canvasWrapper: {
    borderRadius: 12, borderWidth: 1, overflow: 'hidden',
    backgroundColor: '#ffffff', position: 'relative',
  },
  templateToggle: { marginTop: 12 },
  templateToggleContent: { flexDirection: 'row-reverse' },
  actions: { flexDirection: 'row', gap: 12, marginTop: 16, width: '100%' },
  actionButton: { flex: 1 },
  resultBox: { marginTop: 24, alignItems: 'center', width: '100%' },
});