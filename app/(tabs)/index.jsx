// app/(tabs)/index.jsx
import { useState, useCallback, useMemo, useRef } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Text, ActivityIndicator, SegmentedButtons, useTheme,
  Button, ProgressBar, Snackbar,
} from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getDb } from '../../src/db';
import { useVoicevox } from '../../src/voicevox/useVoicevox';

const QUIZ_LIMIT = 10;
const MIN_QUIZ_SELECTION = 4;
const MIN_WRITE_SELECTION = 1;

const ROW_NAMES = {
  vowels: 'Гласные',
  k: 'Ряд К',
  s: 'Ряд С',
  t: 'Ряд Т',
  n: 'Ряд Н',
  h: 'Ряд Х',
  m: 'Ряд М',
  y: 'Ряд Я',
  r: 'Ряд Р',
  w: 'Ряд В',
  nn: 'Н',
  g: 'Ряд Г',
  z: 'Ряд ДЗ',
  d: 'Ряд Д',
  b: 'Ряд Б',
  p: 'Ряд П',
  yoon: 'Мягкие слоги',
};

function pickRandom(arr, n) {
  if (arr.length <= n) return arr.slice();
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

export default function KanaScreen() {
  const theme = useTheme();
  const router = useRouter();
  const voicevox = useVoicevox();
  const [type, setType] = useState('hiragana');
  const [kana, setKana] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadedType, setLoadedType] = useState(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [snack, setSnack] = useState({ visible: false, message: '' });

  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const myId = ++requestIdRef.current;

    const needsLoader = !loadedType || loadedType !== type;

    if (needsLoader) {
      setLoading(true);
    }

    try {
      const db = await getDb();
      const rows = await db.getAllAsync(
        'SELECT * FROM kana WHERE type = ? ORDER BY rowid',
        [type]
      );
      if (myId === requestIdRef.current) {
        setKana(rows);
        setLoadedType(type);
      }
    } finally {
      if (myId === requestIdRef.current && needsLoader) {
        setLoading(false);
      }
    }
  }, [type, loadedType]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const changeType = useCallback((newType) => {
    setType(newType);
    setLoadedType(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const enterSelectionMode = useCallback(() => {
    setSelectionMode(true);
    setSelectedIds(new Set());
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelected = useCallback((id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleRow = useCallback((rowId, items) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      const allSelected = items.every(it => next.has(it.id));
      if (allSelected) items.forEach(it => next.delete(it.id));
      else items.forEach(it => next.add(it.id));
      return next;
    });
  }, []);

  const rowState = useCallback((items) => {
    let count = 0;
    for (const it of items) {
      if (selectedIds.has(it.id)) count++;
    }
    if (count === 0) return 'none';
    if (count === items.length) return 'all';
    return 'partial';
  }, [selectedIds]);

  const learnedList = useMemo(() => kana.filter(k => k.learned), [kana]);
  const learnedCount = learnedList.length;
  const total = kana.length || 0;
  const progress = total > 0 ? learnedCount / total : 0;
  const progressPercent = Math.round(progress * 100);

  const quizLearnedSize = Math.min(QUIZ_LIMIT, learnedCount);
  const writeLearnedSize = Math.min(QUIZ_LIMIT, learnedCount);

  const goQuizLearned = useCallback(() => {
    if (learnedCount < MIN_QUIZ_SELECTION) {
      setSnack({
        visible: true,
        message: `Для теста нужно минимум ${MIN_QUIZ_SELECTION} изученных символа`,
      });
      return;
    }
    const ids = pickRandom(learnedList.map(k => k.id), QUIZ_LIMIT);
    router.push(`/quiz?ids=${ids.map(encodeURIComponent).join(',')}`);
  }, [router, learnedList, learnedCount]);

  const goWriteLearned = useCallback(() => {
    if (learnedCount < MIN_WRITE_SELECTION) {
      setSnack({
        visible: true,
        message: 'Сначала отметьте хотя бы 1 изученный символ',
      });
      return;
    }
    const ids = pickRandom(learnedList.map(k => k.id), QUIZ_LIMIT);
    router.push(`/writing-quiz?ids=${ids.map(encodeURIComponent).join(',')}`);
  }, [router, learnedList, learnedCount]);

  const goQuizAll = useCallback(() => {
    if (total === 0) return;
    router.push(`/quiz?type=${type}&limit=all`);
  }, [router, type, total]);

  const goWriteAll = useCallback(() => {
    if (total === 0) return;
    router.push(`/writing-quiz?type=${type}&limit=all`);
  }, [router, type, total]);

  const goQuizSelected = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length < MIN_QUIZ_SELECTION) {
      setSnack({
        visible: true,
        message: `Для теста нужно минимум ${MIN_QUIZ_SELECTION} символа`,
      });
      return;
    }
    router.push(`/quiz?ids=${ids.map(encodeURIComponent).join(',')}&limit=all`);
  }, [router, selectedIds]);

  const goWriteSelected = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length < MIN_WRITE_SELECTION) {
      setSnack({ visible: true, message: 'Выберите хотя бы 1 символ' });
      return;
    }
    router.push(`/writing-quiz?ids=${ids.map(encodeURIComponent).join(',')}&limit=all`);
  }, [router, selectedIds]);

  const groups = useMemo(() => {
    const out = [];
    let currentGroup = null;
    for (const k of kana) {
      if (!currentGroup || currentGroup.row !== k.row) {
        currentGroup = { row: k.row, items: [] };
        out.push(currentGroup);
      }
      currentGroup.items.push(k);
    }
    return out;
  }, [kana]);

  const voicevoxDisabled = useMemo(
    () => !voicevox.isReady || voicevox.synthesizing,
    [voicevox.isReady, voicevox.synthesizing]
  );

  const speakWithVoicevox = useCallback(async (char) => {
    if (!voicevox.isReady) return;
    try { await voicevox.speak(char); } catch {}
  }, [voicevox.isReady, voicevox.speak]);

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <View style={styles.top}>
        <SegmentedButtons
          value={type}
          onValueChange={changeType}
          buttons={[
            { value: 'hiragana', label: 'Хирагана' },
            { value: 'katakana', label: 'Катакана' },
          ]}
        />

        <View style={styles.progressRow}>
          {selectionMode ? (
            <Text variant="titleMedium">Выбрано: {selectedIds.size}</Text>
          ) : (
            <Text variant="titleMedium">
              Изучено: {learnedCount} / {total || '—'}
              {total > 0 ? ` · ${progressPercent}%` : ''}
            </Text>
          )}
        </View>

        {!selectionMode ? (
          <View style={styles.actionsRow}>
            <Button
              mode="outlined"
              icon="checkbox-multiple-marked-outline"
              compact
              onPress={enterSelectionMode}
              disabled={total === 0}
              style={styles.actionBtn}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
            >
              Выбрать
            </Button>
            <Button
              mode="contained-tonal"
              icon="pencil"
              compact
              onPress={goWriteLearned}
              disabled={learnedCount < MIN_WRITE_SELECTION}
              style={styles.actionBtn}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
            >
              Писать ({writeLearnedSize})
            </Button>
            <Button
              mode="contained"
              icon="play-circle"
              compact
              onPress={goQuizLearned}
              disabled={learnedCount < MIN_QUIZ_SELECTION}
              style={styles.actionBtn}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
            >
              Тест ({quizLearnedSize})
            </Button>
          </View>
        ) : (
          <View style={styles.actionsRow}>
            <Button
              mode="outlined"
              compact
              onPress={exitSelectionMode}
              style={styles.actionBtn}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
            >
              Отмена
            </Button>
            <Button
              mode="contained-tonal"
              icon="pencil"
              compact
              onPress={goWriteSelected}
              disabled={selectedIds.size < MIN_WRITE_SELECTION}
              style={styles.actionBtn}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
            >
              Писать ({selectedIds.size})
            </Button>
            <Button
              mode="contained"
              icon="play-circle"
              compact
              onPress={goQuizSelected}
              disabled={selectedIds.size < MIN_QUIZ_SELECTION}
              style={styles.actionBtn}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
            >
              Тест ({selectedIds.size})
            </Button>
          </View>
        )}

        {!selectionMode && total > 0 ? (
          <View style={styles.secondaryRow}>
            <Button
              mode="text"
              icon="text-box-multiple-outline"
              compact
              onPress={goWriteAll}
              style={styles.secondaryBtn}
              labelStyle={styles.secondaryLabel}
            >
              Письмо всех ({total})
            </Button>
            <Button
              mode="text"
              icon="format-list-checks"
              compact
              onPress={goQuizAll}
              style={styles.secondaryBtn}
              labelStyle={styles.secondaryLabel}
            >
              Тест всех ({total})
            </Button>
          </View>
        ) : null}

        <ProgressBar progress={progress} style={styles.progressBar} />
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loader} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {groups.map(g => {
            const state = rowState(g.items);
            const iconName =
              state === 'all'
                ? 'checkbox-marked'
                : state === 'partial'
                ? 'minus-box'
                : 'checkbox-blank-outline';

            return (
              <View key={g.row} style={styles.group}>
                <Pressable
                  disabled={!selectionMode}
                  onPress={() => toggleRow(g.row, g.items)}
                  style={styles.rowHeader}
                >
                  {selectionMode && (
                    <MaterialCommunityIcons
                      name={iconName}
                      size={20}
                      color={
                        state === 'none'
                          ? theme.colors.onSurfaceVariant
                          : theme.colors.primary
                      }
                      style={styles.rowHeaderIcon}
                    />
                  )}
                  <Text
                    variant="labelLarge"
                    style={{ color: theme.colors.onSurfaceVariant, flex: 1 }}
                  >
                    {ROW_NAMES[g.row] || g.row} — {g.items.filter(i => i.learned).length}/{g.items.length}
                  </Text>
                  {selectionMode && state !== 'none' && (
                    <Text
                      variant="labelSmall"
                      style={{ color: theme.colors.primary }}
                    >
                      {g.items.filter(i => selectedIds.has(i.id)).length}/{g.items.length}
                    </Text>
                  )}
                </Pressable>

                <View style={styles.grid}>
                  {g.items.map(k => {
                    const isSelected = selectedIds.has(k.id);
                    const bg = isSelected
                      ? theme.colors.primary
                      : k.learned
                      ? theme.colors.primaryContainer
                      : theme.colors.surfaceVariant;
                    const border = isSelected
                      ? theme.colors.primary
                      : k.learned
                      ? theme.colors.primary
                      : theme.colors.outlineVariant;
                    const textColor = isSelected
                      ? theme.colors.onPrimary
                      : k.learned
                      ? theme.colors.onPrimaryContainer
                      : theme.colors.onSurfaceVariant;

                    return (
                      <View key={k.id} style={styles.tileWrapper}>
                        <Pressable
                          onPress={() => {
                            if (selectionMode) toggleSelected(k.id);
                            else router.push(`/lesson/${encodeURIComponent(k.char)}`);
                          }}
                          style={[
                            styles.tile,
                            { backgroundColor: bg, borderColor: border },
                          ]}
                        >
                          <Text style={[styles.tileChar, { color: textColor }]}>
                            {k.char}
                          </Text>
                          <Text style={[styles.tileRomaji, { color: textColor }]}>
                            {k.romaji}
                          </Text>

                          {isSelected && (
                            <View style={styles.checkBadge}>
                              <MaterialCommunityIcons
                                name="check"
                                size={10}
                                color={theme.colors.onPrimary}
                              />
                            </View>
                          )}

                          {!selectionMode && (
                            <Pressable
                              hitSlop={8}
                              onPress={() => speakWithVoicevox(k.char)}
                              disabled={voicevoxDisabled}
                              style={[
                                styles.soundBadge,
                                { opacity: voicevoxDisabled ? 0.3 : 0.75 },
                              ]}
                            >
                              <MaterialCommunityIcons
                                name="volume-medium"
                                size={14}
                                color={textColor}
                              />
                            </Pressable>
                          )}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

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
  top: { padding: 16 },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
  },
  actionsRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
  actionBtn: { flex: 1 },
  actionContent: { paddingHorizontal: 6 },
  actionLabel: { fontSize: 11, marginLeft: 6, marginRight: 2 },
  secondaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  secondaryBtn: { flex: 1 },
  secondaryLabel: { fontSize: 11 },
  progressBar: { marginTop: 12, borderRadius: 4 },
  loader: { marginTop: 32 },
  scroll: { paddingHorizontal: 16, paddingBottom: 24 },
  group: { marginBottom: 20 },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    paddingVertical: 4,
  },
  rowHeaderIcon: { marginRight: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tileWrapper: { position: 'relative' },
  tile: {
    width: 60,
    height: 60,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileChar: { fontSize: 22, lineHeight: 28 },
  tileRomaji: { fontSize: 11, marginTop: 2 },
  soundBadge: { position: 'absolute', top: 2, right: 2, padding: 2 },
  checkBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});