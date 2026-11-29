// app/review-session.jsx
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  View, ScrollView, StyleSheet, Pressable, Animated, Easing,
  PanResponder, Dimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import {
  Appbar, Text, Button, useTheme, ActivityIndicator, Divider,
  Snackbar, IconButton,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { NitroDigitalInk } from '@nitro-mlkit/digital-ink';
import {
  getReviewQueue, getPracticeQueue, reviewCardWithUndo, undoReview,
  getDeck, enrichCardsPitch, ALL_DECK_ID,
} from '../src/decks';
import { previewInterval, Rating } from '../src/srs';
import { useVoicevox } from '../src/voicevox/useVoicevox';
import { kanaToRomaji, kanaToCyrillic } from '../src/utils/transliterate';
import { getPitchDisplay } from '../src/utils/pitch';
import { startSession, finishSession, recordAttempt, recordEvent } from '../src/stats';
import { maybeRequestReview } from '../src/rustore/review';

// ---------- Ёон: маленькие каны ----------
const SMALL_KANA = new Set([
  'ゃ','ゅ','ょ','ャ','ュ','ョ','ぁ','ぃ','ぅ','ぇ','ぉ','ァ','ィ','ゥ','ェ','ォ',
  'ゎ','ヮ','ゕ','ゖ','ヵ','ヶ','っ','ッ',
]);
const isSmall = (c) => SMALL_KANA.has(c);

const TO_SMALL = {
  'あ':'ぁ','い':'ぃ','う':'ぅ','え':'ぇ','お':'ぉ',
  'や':'ゃ','ゆ':'ゅ','よ':'ょ','わ':'ゎ',
  'つ':'っ','か':'ゕ','け':'ゖ',
  'ア':'ァ','イ':'ィ','ウ':'ゥ','エ':'ェ','オ':'ォ',
  'ヤ':'ャ','ユ':'ュ','ヨ':'ョ','ワ':'ヮ',
  'ツ':'ッ','カ':'ヵ','ケ':'ヶ',
};
const TO_LARGE = Object.fromEntries(Object.entries(TO_SMALL).map(([k, v]) => [v, k]));

const toSmallKana = (c) => TO_SMALL[c] || c;
const toLargeKana = (c) => TO_LARGE[c] || c;
const toggleSize = (c) => (isSmall(c) ? toLargeKana(c) : toSmallKana(c));

const RATING_CONFIG = [
  { rating: Rating.Again, label: 'Снова', icon: 'close-circle', color: '#f44336' },
  { rating: Rating.Hard,  label: 'Трудно', icon: 'alert-circle', color: '#ff9800' },
  { rating: Rating.Good,  label: 'Хорошо', icon: 'check-circle', color: '#4caf50' },
  { rating: Rating.Easy,  label: 'Легко', icon: 'star-circle', color: '#2196f3' },
];

const UNDO_WINDOW_MS = 5000;
const MLKIT_LANG = 'ja';
const CANVAS_SIZE = Math.min(Dimensions.get('window').width - 48, 320);
const VIEWBOX = 1024;
const SCALE = VIEWBOX / CANVAS_SIZE;
const USER_STROKE_WIDTH = 22;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function fmtInterval(days) {
  if (!Number.isFinite(days) || days <= 0) return 'сейчас';
  if (days === 1) return '1 д';
  if (days < 30) return `${days} д`;
  if (days < 365) return `${Math.round(days / 30)} мес`;
  return `${(days / 365).toFixed(1)} г`;
}

function normalizePitchDisplay(pitch) {
  if (!pitch) return null;
  const s = String(pitch).replace(/[-\s]/g, '');
  if (!s || !/^[HL]+$/i.test(s)) return null;
  return s.toUpperCase().split('').join('-');
}

function splitGlosses(back) {
  if (!back) return [];
  const s = String(back).trim();
  if (!s) return [];
  let parts = s.split(/\s+\|\s+/);
  if (parts.length === 1) parts = s.split(/,\s+/);
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const v = p.trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out.length > 0 ? out : [s];
}

function buildTranscriptions(front) {
  if (!front) return [];
  const parts = String(front).split(',').map(s => s.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    let romaji = '';
    let cyr = '';
    try { romaji = kanaToRomaji(p); } catch {}
    try { cyr = kanaToCyrillic(p); } catch {}
    let line = '';
    if (romaji && cyr) line = `${romaji} · ${cyr}`;
    else line = romaji || cyr || p;
    if (!line || seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  return out;
}

function firstKana(front) {
  if (!front) return '';
  const arr = String(front).split(',').map(s => s.trim()).filter(Boolean);
  return arr[0] || '';
}

function strokeToPath(stroke) {
  if (!stroke || stroke.length < 2) return '';
  return stroke.reduce((acc, point, i) => {
    const x = point.x * SCALE;
    const y = point.y * SCALE;
    if (i === 0) return `M ${x} ${y}`;
    return `${acc} L ${x} ${y}`;
  }, '');
}

// ---------- FlipCard (3D-флип с рабочим скроллом) ----------
function FlipCard({ front, katakana, kanji, back, notes, pitch, flipped, onToggle, theme }) {
  const anim = useRef(new Animated.Value(0)).current;
  const glosses = useMemo(() => splitGlosses(back), [back]);
  const transcriptions = useMemo(() => buildTranscriptions(front), [front]);
  const faceTranscription = transcriptions[0] || null;
  const pitchDisplay = useMemo(() => {
    const fromCard = normalizePitchDisplay(pitch);
    if (fromCard) return fromCard;
    const fromTable = getPitchDisplay(firstKana(front));
    return fromTable || null;
  }, [pitch, front]);

  useEffect(() => {
    Animated.timing(anim, {
      toValue: flipped ? 1 : 0,
      duration: 420,
      useNativeDriver: true,
      easing: Easing.inOut(Easing.cubic),
    }).start();
  }, [flipped, anim]);

  const frontStyle = {
    transform: [
      { perspective: 1000 },
      { rotateY: anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) },
    ],
  };
  const backStyle = {
    transform: [
      { perspective: 1000 },
      { rotateY: anim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }) },
    ],
  };
  const faceSurface = {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.outlineVariant,
    shadowColor: theme.colors.shadow || '#000',
  };

  return (
    <View style={styles.flipContainer}>
      <Animated.View
        style={[styles.flipFace, faceSurface, frontStyle, {
          pointerEvents: flipped ? 'none' : 'auto',
        }]}
      >
        <Pressable onPress={onToggle} style={styles.faceInner}>
          <Text
            style={[styles.frontText, { color: theme.colors.onSurface }]}
            adjustsFontSizeToFit
            numberOfLines={2}
          >
            {front}
          </Text>
          {katakana ? (
            <Text style={[styles.frontSecondary, { color: theme.colors.primary }]} numberOfLines={1}>
              {katakana}
            </Text>
          ) : null}
          {kanji ? (
            <Text style={[styles.frontSecondary, { color: theme.colors.onSurfaceVariant }]} numberOfLines={1}>
              {kanji}
            </Text>
          ) : null}
          {faceTranscription ? (
            <Text style={[styles.frontTranscription, { color: theme.colors.primary }]} numberOfLines={1}>
              {faceTranscription}
            </Text>
          ) : null}
          {pitchDisplay ? (
            <Text style={[styles.frontPitch, { color: theme.colors.onSurfaceVariant }]} numberOfLines={1}>
              Тон: {pitchDisplay}
            </Text>
          ) : null}
          <Text style={[styles.flipHint, { color: theme.colors.onSurfaceVariant }]}>
            Нажмите, чтобы увидеть ответ
          </Text>
        </Pressable>
      </Animated.View>

      <Animated.View
        style={[styles.flipFace, faceSurface, backStyle, {
          pointerEvents: flipped ? 'auto' : 'none',
        }]}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.backScrollContent}
          showsVerticalScrollIndicator
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {glosses.length === 1 ? (
            <Text style={[styles.backText, { color: theme.colors.onSurface }]}>{glosses[0]}</Text>
          ) : (
            <View style={styles.glossList}>
              {glosses.map((g, i) => (
                <View key={`g-${i}-${g}`} style={styles.glossItem}>
                  <Text style={[styles.glossBullet, { color: theme.colors.primary }]}>•</Text>
                  <Text style={[styles.glossText, { color: theme.colors.onSurface }]}>{g}</Text>
                </View>
              ))}
            </View>
          )}

          {transcriptions.length === 1 ? (
            <Text style={[styles.backTranscription, { color: theme.colors.primary }]}>
              {transcriptions[0]}
            </Text>
          ) : transcriptions.length > 1 ? (
            <View style={styles.transcriptionList}>
              {transcriptions.map((t, i) => (
                <Text key={`t-${i}-${t}`} style={[styles.transcriptionLine, { color: theme.colors.primary }]}>
                  {t}
                </Text>
              ))}
            </View>
          ) : null}

          {pitchDisplay ? (
            <Text style={[styles.backPitch, { color: theme.colors.onSurfaceVariant }]}>
              Тон: {pitchDisplay}
            </Text>
          ) : null}

          {notes ? (
            <Text style={[styles.backNotes, { color: theme.colors.onSurfaceVariant }]}>{notes}</Text>
          ) : null}

          <Pressable onPress={onToggle} style={styles.backFlipBtn}>
            <MaterialCommunityIcons
              name="rotate-3d-variant"
              size={18}
              color={theme.colors.primary}
            />
            <Text style={{ color: theme.colors.primary, marginLeft: 6, fontSize: 13 }}>
              Показать лицевую сторону
            </Text>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

// ---------- Canvas ----------
function WritingCanvas({ strokes, onChange, theme, disabled }) {
  const [currentStroke, setCurrentStroke] = useState(null);
  const currentStrokeRef = useRef(null);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderGrant: (evt) => {
        if (disabled) return;
        const { locationX, locationY } = evt.nativeEvent;
        currentStrokeRef.current = [{ x: locationX, y: locationY }];
        setCurrentStroke(currentStrokeRef.current);
      },
      onPanResponderMove: (evt) => {
        if (disabled) return;
        const { locationX, locationY } = evt.nativeEvent;
        if (currentStrokeRef.current) {
          currentStrokeRef.current = [
            ...currentStrokeRef.current,
            { x: locationX, y: locationY },
          ];
          setCurrentStroke(currentStrokeRef.current);
        }
      },
      onPanResponderRelease: () => {
        if (disabled) return;
        const finished = currentStrokeRef.current;
        if (finished && finished.length > 1) {
          onChange([...strokesRef.current, finished]);
        }
        currentStrokeRef.current = null;
        setCurrentStroke(null);
      },
    })
  ).current;

  return (
    <View style={[styles.canvasWrapper, {
      borderColor: theme.colors.outlineVariant,
      width: CANVAS_SIZE, height: CANVAS_SIZE,
    }]}>
      <Svg width={CANVAS_SIZE} height={CANVAS_SIZE} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
        <Path d={`M ${VIEWBOX / 2} 0 L ${VIEWBOX / 2} ${VIEWBOX}`}
          stroke={theme.colors.outlineVariant} strokeWidth={2}
          strokeDasharray="24,18" opacity={0.35} fill="none" />
        <Path d={`M 0 ${VIEWBOX / 2} L ${VIEWBOX} ${VIEWBOX / 2}`}
          stroke={theme.colors.outlineVariant} strokeWidth={2}
          strokeDasharray="24,18" opacity={0.35} fill="none" />
        {strokes.map((stroke, i) => (
          <Path key={`s-${i}`} d={strokeToPath(stroke)} fill="none"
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
  );
}

// ---------- Плитка символа с переключением размера ----------
function CharTile({ chunk, theme, onRemove, onEdit, onToggleSize }) {
  const small = isSmall(chunk.recognized);
  return (
    <View style={styles.charTileWrap}>
      <Pressable onPress={onEdit}>
        <View style={[
          styles.charTile,
          small ? styles.charTileSmall : null,
          { borderColor: theme.colors.outlineVariant, backgroundColor: theme.colors.surfaceVariant },
        ]}>
          <Text style={[
            styles.charTileText,
            small ? styles.charTileTextSmall : null,
            { color: theme.colors.onSurface },
          ]}>
            {chunk.recognized}
          </Text>
        </View>
      </Pressable>
      <IconButton
        icon="close-circle"
        size={16}
        onPress={onRemove}
        style={styles.charTileRemove}
      />
      <IconButton
        icon="swap-vertical"
        size={16}
        onPress={onToggleSize}
        style={styles.charTileToggle}
      />
    </View>
  );
}

// ---------- Основной экран ----------
export default function ReviewSessionScreen() {
  const { deck: deckParam, mode, practice: practiceParam } = useLocalSearchParams();
  const deckId = typeof deckParam === 'string' && deckParam.length > 0 ? deckParam : null;
  const isWriting = mode === 'writing';
  const isPractice = mode === 'practice' || practiceParam === '1';
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const voicevox = useVoicevox();

  const [deck, setDeck] = useState(null);
  const [queue, setQueue] = useState([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(!!deckId);
  const [flipped, setFlipped] = useState(false);
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [undoSnack, setUndoSnack] = useState({ visible: false, label: '' });
  const [previewIntervals, setPreviewIntervals] = useState({});
  const [done, setDone] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);

  const [chunks, setChunks] = useState([]);
  const [currentStrokes, setCurrentStrokes] = useState([]);
  const [editingIndex, setEditingIndex] = useState(null);
  const [writeCheckResult, setWriteCheckResult] = useState(null);
  const [writeChecking, setWriteChecking] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);

  const cardStartedAtRef = useRef(Date.now());
  const undoRef = useRef(null);
  const sessionIdRef = useRef(null);
  const finishedSessionRef = useRef(false);

  const resetWritingState = () => {
    setChunks([]);
    setCurrentStrokes([]);
    setEditingIndex(null);
    setWriteCheckResult(null);
    setHintVisible(false);
  };

  const load = useCallback(async () => {
    if (!deckId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [d, q] = await Promise.all([
        getDeck(deckId),
        isPractice ? getPracticeQueue(deckId, 100) : getReviewQueue(deckId, 100),
      ]);
      const enriched = await enrichCardsPitch(q).catch(() => q);
      const shuffled = shuffle(enriched);
      setDeck(d);
      setQueue(shuffled);
      setIdx(0);
      setFlipped(false);
      setDone(shuffled.length === 0);
      setReviewedCount(0);
      setCorrectCount(0);
      setUndoSnack({ visible: false, label: '' });
      resetWritingState();
      undoRef.current = null;
      finishedSessionRef.current = false;
      sessionIdRef.current = null;
      cardStartedAtRef.current = Date.now();

      if (!isPractice && shuffled.length > 0) {
        sessionIdRef.current = await startSession(isWriting ? 'writing-review' : 'deck-review', {
          deck_id: deckId,
          deck_name: d?.name || null,
          size: shuffled.length,
        });
      }
    } catch {
      setSnack({ visible: true, message: 'Не удалось загрузить очередь' });
    } finally {
      setLoading(false);
    }
  }, [deckId, isPractice, isWriting]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const current = queue[idx];

  useEffect(() => {
    if (!current || !flipped || isPractice) { setPreviewIntervals({}); return; }
    const out = {};
    for (const r of RATING_CONFIG) {
      try { out[r.rating] = previewInterval(current, r.rating); }
      catch { out[r.rating] = null; }
    }
    setPreviewIntervals(out);
  }, [current, flipped, isPractice]);

  useEffect(() => {
    if (!undoSnack.visible) return;
    const t = setTimeout(() => setUndoSnack({ visible: false, label: '' }), UNDO_WINDOW_MS);
    return () => clearTimeout(t);
  }, [undoSnack.visible]);

  const handleRating = async (rating) => {
    if (!current) return;
    if (!isPractice && !isWriting && !flipped) return;
    if (isWriting && !writeCheckResult) return;
    if (isPractice && !isWriting && !flipped) return;
    const durationMs = Date.now() - cardStartedAtRef.current;

    try {
      if (!isPractice) {
        const result = await reviewCardWithUndo(current.id, rating, durationMs, deckId);
        undoRef.current = {
          cardId: current.id,
          previous: result.previous,
          reviewId: result.reviewId,
          prevIdx: idx,
        };
        const label = RATING_CONFIG.find(r => r.rating === rating)?.label || '';
        setUndoSnack({ visible: true, label });
        recordAttempt({
          sessionId: sessionIdRef.current,
          kanaId: current.id,
          kanaChar: current.front || null,
          kind: isWriting ? 'writing-review' : 'deck-review',
          result: rating === Rating.Again ? 'wrong' : 'correct',
          durationMs,
          recognized: writeCheckResult?.recognizedText || null,
        });
      }
      setReviewedCount(c => c + 1);
      if (rating !== Rating.Again) setCorrectCount(c => c + 1);
      if (idx + 1 >= queue.length) setDone(true);
      else {
        setIdx(i => i + 1);
        setFlipped(false);
        resetWritingState();
        cardStartedAtRef.current = Date.now();
      }
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Ошибка записи') });
    }
  };

  const handleUndo = useCallback(async () => {
    const u = undoRef.current;
    if (!u) return;
    setUndoSnack({ visible: false, label: '' });
    try {
      await undoReview(u.cardId, u.previous, u.reviewId, deckId);
      undoRef.current = null;
      setIdx(u.prevIdx);
      setDone(false);
      setFlipped(false);
      resetWritingState();
      setReviewedCount(c => Math.max(0, c - 1));
      finishedSessionRef.current = false;
    } catch {
      setSnack({ visible: true, message: 'Не удалось отменить' });
    }
  }, [deckId]);

  const speakFront = useCallback(() => {
    if (!current) return;
    const raw = current.reading || current.front;
    if (!raw) return;
    const text = String(raw).split(',')[0].trim();
    if (!text) return;
    if (!voicevox.isReady) {
      setSnack({ visible: true, message: 'Голос ещё загружается' });
      return;
    }
    voicevox.speak(text)
      .then(() => recordEvent('speak'))
      .catch(() => setSnack({ visible: true, message: 'Не удалось озвучить' }));
  }, [current, voicevox.isReady, voicevox.speak]);

  useEffect(() => {
    if (!done || finishedSessionRef.current) return;
    if (isPractice) return;
    if (!sessionIdRef.current) return;
    finishedSessionRef.current = true;
    finishSession(sessionIdRef.current, {
      total: queue.length,
      good: correctCount,
      meta: { deck_id: deckId, deck_name: deck?.name || null, mode: isWriting ? 'writing' : 'read' },
    });
    if (queue.length > 0 && correctCount >= Math.ceil(queue.length * 0.7)) {
      maybeRequestReview().catch(() => {});
    }
  }, [done, correctCount, queue.length, deckId, deck, isPractice, isWriting]);

  // ---------- Письмо ----------
  const addChunk = async () => {
    if (currentStrokes.length === 0) return;
    setWriteChecking(true);
    try {
      const downloaded = await NitroDigitalInk.isModelDownloaded(MLKIT_LANG);
      if (!downloaded) await NitroDigitalInk.downloadModel(MLKIT_LANG);

      const inkStrokes = currentStrokes.map(stroke => ({
        points: stroke.map((p, i) => ({ x: p.x, y: p.y, t: i * 16 })),
      }));
      const candidates = await NitroDigitalInk.recognize(inkStrokes, MLKIT_LANG);
      let recognized = (candidates || [])[0]?.text || '?';

      // Автоматическая конвертация в маленькую, если ожидается ёон
      const targetWord = firstKana(current?.front || '');
      const targetChars = Array.from(targetWord);
      const pos = editingIndex !== null ? editingIndex : chunks.length;
      const expectedChar = targetChars[pos] || null;
      if (expectedChar && isSmall(expectedChar)) {
        recognized = toSmallKana(recognized);
      }

      const newChunk = { strokes: currentStrokes, recognized };
      if (editingIndex !== null) {
        setChunks(prev => prev.map((c, i) => (i === editingIndex ? newChunk : c)));
        setEditingIndex(null);
      } else {
        setChunks(prev => [...prev, newChunk]);
      }
      setCurrentStrokes([]);
    } catch {
      setSnack({ visible: true, message: 'Не удалось распознать символ' });
    } finally {
      setWriteChecking(false);
    }
  };

  const removeChunk = (index) => {
    setChunks(prev => prev.filter((_, i) => i !== index));
    if (editingIndex === index) {
      setEditingIndex(null);
      setCurrentStrokes([]);
    }
  };

  const editChunk = (index) => {
    const chunk = chunks[index];
    if (!chunk) return;
    setEditingIndex(index);
    setCurrentStrokes(chunk.strokes);
    setChunks(prev => prev.filter((_, i) => i !== index));
  };

  const toggleChunkSize = (index) => {
    setChunks(prev => prev.map((c, i) =>
      i === index ? { ...c, recognized: toggleSize(c.recognized) } : c
    ));
    setWriteCheckResult(null);
  };

  const checkWriting = () => {
    if (!current || chunks.length === 0) return;
    try {
      const writtenText = chunks.map(c => c.recognized).join('');
      const targets = new Set();
      const addAll = (val) => {
        if (!val) return;
        for (const v of String(val).split(/[,，]/)) {
          const t = v.trim();
          if (t) targets.add(t);
        }
      };
      addAll(current.front);
      addAll(current.reading);
      addAll(current.katakana);
      addAll(current.kanji);
      const targetList = Array.from(targets);
      const matchedTarget = targetList.find(t => t === writtenText) || null;

      setWriteCheckResult({
        recognizedText: writtenText,
        matchedTarget,
        success: !!matchedTarget,
        otherWritings: matchedTarget ? targetList.filter(t => t !== matchedTarget) : targetList,
      });
    } catch {
      setWriteCheckResult({ error: true });
    }
  };

  const exitSession = useCallback(() => {
    if (router.canGoBack?.()) router.back();
    else router.replace('/decks');
  }, [router]);

  if (!deckId) {
    return (
      <View style={[styles.flex, styles.center, { backgroundColor: theme.colors.background }]}>
        <Text>Колода не указана</Text>
        <Button mode="outlined" onPress={exitSession} style={{ marginTop: 12 }}>Назад</Button>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={exitSession} />
          <Appbar.Content title="Повторение" />
        </Appbar.Header>
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  if (done) {
    const title = (deck?.name || 'Повторение')
      + (isPractice ? ' · тренировка' : isWriting ? ' · прописи' : '');
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={exitSession} />
          <Appbar.Content title={title}
            titleStyle={deck?.id === ALL_DECK_ID ? { color: theme.colors.tertiary } : undefined} />
        </Appbar.Header>
        <View style={styles.doneBox}>
          <MaterialCommunityIcons name="check-decagram" size={72} color={theme.colors.primary} />
          <Text variant="headlineSmall" style={{ marginTop: 16, textAlign: 'center' }}>
            {reviewedCount > 0 ? `Пройдено ${reviewedCount}` : 'Всё повторено!'}
          </Text>
          <Button mode="contained-tonal" icon="arrow-left" onPress={exitSession} style={{ marginTop: 24 }}>
            Назад
          </Button>
        </View>
      </View>
    );
  }

  if (!current) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={exitSession} />
          <Appbar.Content title="Повторение" />
        </Appbar.Header>
        <Text style={{ padding: 16 }}>Карточки не найдены.</Text>
      </View>
    );
  }

  const subtitle = isPractice
    ? (isWriting ? 'прописи (без SRS)' : 'тренировка (без SRS)')
    : (isWriting ? 'прописи (SRS)' : undefined);

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={exitSession} />
        <Appbar.Content title={deck?.name || 'Повторение'} subtitle={subtitle}
          titleStyle={deck?.id === ALL_DECK_ID ? { color: theme.colors.tertiary } : undefined} />
        <Appbar.Action icon="refresh" onPress={load} />
      </Appbar.Header>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.progressRow}>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {idx + 1} из {queue.length}
          </Text>
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {isPractice ? `просмотрено: ${reviewedCount}` : `повторено: ${reviewedCount}`}
          </Text>
        </View>

        {undoSnack.visible ? (
          <View style={[styles.undoPill, { backgroundColor: theme.colors.inverseSurface }]}>
            <Text variant="labelMedium" style={{ color: theme.colors.inverseOnSurface }}>
              Оценено: {undoSnack.label}
            </Text>
            <Button compact mode="text" onPress={handleUndo}
              textColor={theme.colors.inversePrimary} labelStyle={{ fontSize: 13 }}>
              Отменить
            </Button>
          </View>
        ) : null}

        {isWriting ? (
          <View>
            <View style={[styles.writingHeader, { backgroundColor: theme.colors.surfaceVariant }]}>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Напишите по-японски:
              </Text>
              <Text style={[styles.writingTarget, { color: theme.colors.onSurface }]} numberOfLines={3}>
                {current.back}
              </Text>
              {hintVisible && current.reading ? (
                <Text style={{ color: theme.colors.primary, fontSize: 18, marginTop: 6 }}>
                  {current.reading}
                </Text>
              ) : null}
            </View>

            {!writeCheckResult ? (
              <Button mode="text" compact
                icon={hintVisible ? 'lightbulb-off-outline' : 'lightbulb-outline'}
                onPress={() => setHintVisible(v => !v)}
                style={{ alignSelf: 'center', marginTop: 4 }}>
                {hintVisible ? 'Скрыть подсказку' : 'Подсказка'}
              </Button>
            ) : null}

            {chunks.length > 0 ? (
              <View style={styles.charsRow}>
                {chunks.map((chunk, i) => (
                  <CharTile
                    key={i}
                    chunk={chunk}
                    theme={theme}
                    onRemove={() => removeChunk(i)}
                    onEdit={() => editChunk(i)}
                    onToggleSize={() => toggleChunkSize(i)}
                  />
                ))}
              </View>
            ) : null}

            <WritingCanvas
              strokes={currentStrokes}
              onChange={setCurrentStrokes}
              theme={theme}
              disabled={writeChecking || !!writeCheckResult}
            />

            {!writeCheckResult ? (
              <View style={styles.writingActions}>
                <Button mode="outlined"
                  onPress={() => setCurrentStrokes([])}
                  disabled={currentStrokes.length === 0 || writeChecking} compact>
                  Очистить
                </Button>
                <Button mode="contained-tonal"
                  onPress={addChunk}
                  loading={writeChecking}
                  disabled={currentStrokes.length === 0 || writeChecking} compact>
                  {editingIndex !== null ? 'Сохранить символ' : 'Добавить символ'}
                </Button>
              </View>
            ) : null}

            {!writeCheckResult ? (
              <Button mode="contained" icon="check"
                onPress={checkWriting}
                disabled={chunks.length === 0 || currentStrokes.length > 0 || writeChecking}
                style={{ marginTop: 12 }}>
                Проверить
              </Button>
            ) : (
              <View style={{ marginTop: 16 }}>
                <Text variant="titleLarge" style={{
                  color: writeCheckResult.error ? theme.colors.error
                    : writeCheckResult.success ? '#4caf50' : '#f44336',
                  textAlign: 'center',
                }}>
                  {writeCheckResult.error ? 'Ошибка'
                    : writeCheckResult.success ? '✅ Правильно!' : '❌ Не совпало'}
                </Text>
                <Text variant="bodyMedium" style={{ textAlign: 'center', marginTop: 6 }}>
                  Вы написали: {writeCheckResult.recognizedText}
                </Text>
                {writeCheckResult.otherWritings?.length > 0 ? (
                  <Text variant="bodySmall" style={{
                    textAlign: 'center', color: theme.colors.onSurfaceVariant, marginTop: 8,
                  }}>
                    Другие варианты написания: {writeCheckResult.otherWritings.join(', ')}
                  </Text>
                ) : null}
              </View>
            )}
          </View>
        ) : (
          <>
            <FlipCard
              key={current.id}
              front={current.front}
              katakana={current.katakana}
              kanji={current.kanji}
              back={current.back}
              notes={current.notes}
              pitch={current.pitch}
              flipped={flipped}
              onToggle={() => setFlipped(f => !f)}
              theme={theme}
            />
            <View style={styles.frontActions}>
              <Button icon="volume-high" mode="outlined" onPress={speakFront} disabled={!voicevox.isReady}>
                Озвучить
              </Button>
            </View>
            {!flipped ? (
              <Button mode="contained-tonal" icon="eye"
                onPress={() => setFlipped(true)} style={styles.showBtn}
                contentStyle={{ paddingVertical: 6 }}>
                Показать ответ
              </Button>
            ) : null}
          </>
        )}

        {isWriting ? (
          writeCheckResult ? (
            isPractice ? (
              <Button mode="contained-tonal" icon="arrow-right"
                onPress={() => handleRating(Rating.Good)} style={styles.showBtn}
                contentStyle={{ paddingVertical: 6 }}>
                {idx + 1 >= queue.length ? 'Завершить' : 'Дальше'}
              </Button>
            ) : (
              <View style={styles.ratingRow}>
                {RATING_CONFIG.map((r) => (
                  <Pressable key={r.rating} onPress={() => handleRating(r.rating)}
                    style={({ pressed }) => [styles.ratingBtn, {
                      borderColor: r.color,
                      backgroundColor: pressed ? r.color + '22' : 'transparent',
                    }]}>
                    <MaterialCommunityIcons name={r.icon} size={26} color={r.color} />
                    <Text style={[styles.ratingLabel, { color: r.color }]}>{r.label}</Text>
                    <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
                      {previewIntervals[r.rating] != null ? fmtInterval(previewIntervals[r.rating]) : '…'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )
          ) : null
        ) : isPractice ? (
          flipped ? (
            <Button mode="contained-tonal" icon="arrow-right"
              onPress={() => handleRating(Rating.Good)} style={styles.showBtn}
              contentStyle={{ paddingVertical: 6 }}>
              {idx + 1 >= queue.length ? 'Завершить' : 'Дальше'}
            </Button>
          ) : null
        ) : flipped ? (
          <View style={styles.ratingRow}>
            {RATING_CONFIG.map((r) => (
              <Pressable key={r.rating} onPress={() => handleRating(r.rating)}
                style={({ pressed }) => [styles.ratingBtn, {
                  borderColor: r.color,
                  backgroundColor: pressed ? r.color + '22' : 'transparent',
                }]}>
                <MaterialCommunityIcons name={r.icon} size={26} color={r.color} />
                <Text style={[styles.ratingLabel, { color: r.color }]}>{r.label}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
                  {previewIntervals[r.rating] != null ? fmtInterval(previewIntervals[r.rating]) : '…'}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {!isPractice && !isWriting ? (
          <>
            <Divider style={{ marginTop: 24, marginBottom: 8 }} />
            <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}>
              Рейтинг влияет на интервал.
            </Text>
          </>
        ) : isPractice ? (
          <>
            <Divider style={{ marginTop: 24, marginBottom: 8 }} />
            <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}>
              Режим тренировки: прогресс SRS не сохраняется.
            </Text>
          </>
        ) : null}
      </ScrollView>

      <Snackbar visible={snack.visible} onDismiss={() => setSnack({ visible: false, message: '' })} duration={2500}>
        {snack.message}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, flexGrow: 1 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },

  // FlipCard
  flipContainer: { height: 420, position: 'relative' },
  flipFace: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    borderRadius: 16, borderWidth: 1, overflow: 'hidden',
    backfaceVisibility: 'hidden',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18, shadowRadius: 10, elevation: 6,
  },
  faceInner: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  frontText: { fontSize: 56, lineHeight: 68, textAlign: 'center', fontWeight: '500' },
  frontSecondary: { fontSize: 24, lineHeight: 30, textAlign: 'center', marginTop: 6, fontWeight: '400' },
  frontTranscription: { fontSize: 18, lineHeight: 24, textAlign: 'center', marginTop: 6 },
  frontPitch: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 4 },
  flipHint: { fontSize: 12, marginTop: 24, textAlign: 'center', opacity: 0.7 },

  backScrollContent: { padding: 20, flexGrow: 1 },
  backText: { fontSize: 28, lineHeight: 36, textAlign: 'center', fontWeight: '500' },
  glossList: { alignSelf: 'stretch' },
  glossItem: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  glossBullet: { fontSize: 22, lineHeight: 28, marginRight: 10, fontWeight: '600' },
  glossText: { flex: 1, fontSize: 20, lineHeight: 28 },
  backTranscription: { fontSize: 18, lineHeight: 24, textAlign: 'center', marginTop: 14, fontWeight: '500' },
  transcriptionList: { alignSelf: 'stretch', marginTop: 14 },
  transcriptionLine: { fontSize: 16, lineHeight: 22, textAlign: 'center', fontWeight: '500', marginBottom: 2 },
  backPitch: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 10 },
  backNotes: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 12, fontStyle: 'italic' },
  backFlipBtn: {
    marginTop: 16, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20,
  },

  // Writing
  writingHeader: { borderRadius: 12, padding: 16, alignItems: 'center', marginBottom: 8 },
  writingTarget: { fontSize: 32, fontWeight: '600', marginTop: 4, textAlign: 'center' },
  charsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginVertical: 12 },
  charTileWrap: { position: 'relative', alignItems: 'center' },
  charTile: {
    width: 56, height: 56, borderRadius: 10, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  charTileSmall: { width: 40, height: 40 },
  charTileText: { fontSize: 28, fontWeight: '500' },
  charTileTextSmall: { fontSize: 18 },
  charTileRemove: { position: 'absolute', top: -10, right: -10, margin: 0 },
  charTileToggle: { position: 'absolute', bottom: -10, right: -10, margin: 0 },

  canvasWrapper: {
    borderRadius: 12, borderWidth: 1, overflow: 'hidden',
    backgroundColor: '#ffffff', position: 'relative', alignSelf: 'center',
  },
  writingActions: { flexDirection: 'row', gap: 8, marginTop: 12, justifyContent: 'center' },

  undoPill: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingLeft: 14, paddingRight: 4, paddingVertical: 4, borderRadius: 20, marginBottom: 10,
  },
  ratingRow: { flexDirection: 'row', gap: 6, marginTop: 16 },
  ratingBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: 12, borderWidth: 2 },
  ratingLabel: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  frontActions: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 16 },
  showBtn: { marginTop: 16 },
  doneBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});