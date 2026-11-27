// app/deck-quiz.jsx
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Appbar, Text, Button, useTheme, ActivityIndicator, Card,
  ProgressBar, Snackbar, IconButton,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getDeck, getCardsInDeck, ALL_DECK_ID } from '../src/decks';
import { startSession, finishSession, recordAttempt } from '../src/stats';
import { kanaToRomaji, kanaToCyrillic } from '../src/utils/transliterate';
import { useVoicevox } from '../src/voicevox/useVoicevox';

const MAX_QUESTIONS = 20;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildQuiz(cards, limit = MAX_QUESTIONS) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const allBacks = [...new Set(
    cards.map(c => String(c.back || '').trim()).filter(Boolean)
  )];
  if (allBacks.length < MIN_OPTIONS) return null;

  const numOptions = Math.min(MAX_OPTIONS, allBacks.length);
  const shuffled = shuffle([...cards]).slice(0, Math.min(limit, cards.length));
  const questions = [];

  for (const c of shuffled) {
    const correct = String(c.back || '').trim();
    if (!correct) continue;
    const others = allBacks.filter(b => b !== correct);
    if (others.length < numOptions - 1) continue;
    const distractors = shuffle(others).slice(0, numOptions - 1);
    const options = shuffle([correct, ...distractors]);
    questions.push({ card: c, options, correct });
  }

  return questions.length > 0 ? questions : null;
}

export default function DeckQuizScreen() {
  const { deck: deckParam, from } = useLocalSearchParams();
  const deckId = typeof deckParam === 'string' && deckParam.length > 0 ? deckParam : null;
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const voicevox = useVoicevox();

  const [deck, setDeck] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState(null);
  const [snack, setSnack] = useState({ visible: false, message: '' });

  const sessionIdRef = useRef(null);
  const questionStartedAtRef = useRef(Date.now());
  const finishedSessionRef = useRef(false);

  const load = useCallback(async () => {
    if (!deckId) { setLoading(false); setError('Колода не указана'); return; }
    setLoading(true);
    setError(null);
    try {
      const [d, cards] = await Promise.all([
        getDeck(deckId),
        getCardsInDeck(deckId, 500),
      ]);
      setDeck(d);
      const built = buildQuiz(cards);
      if (!built) {
        setError('Для теста нужно минимум 2 карточки с разными переводами');
        setLoading(false);
        return;
      }
      setQuestions(built);
      setIdx(0);
      setSelected(null);
      setCorrectCount(0);
      setFinished(false);
      finishedSessionRef.current = false;

      sessionIdRef.current = await startSession('deck-quiz', {
        deck_id: deckId,
        deck_name: d?.name || null,
        size: built.length,
      });
      questionStartedAtRef.current = Date.now();
    } catch {
      setError('Не удалось загрузить тест');
    } finally {
      setLoading(false);
    }
  }, [deckId]);

  useEffect(() => { load(); }, [load]);

  const current = questions[idx];
  const isAnswered = selected !== null;
  const isCorrect = isAnswered && current && selected === current.correct;

  const transcription = useMemo(() => {
    if (!current) return null;
    const kana = String(current.card.front || '').trim();
    if (!kana) return null;
    const r = kanaToRomaji(kana);
    const c = kanaToCyrillic(kana);
    if (!r && !c) return null;
    return [r, c].filter(Boolean).join(' · ');
  }, [current]);

  const pitch = useMemo(() => {
    if (!current || !current.card.pitch) return null;
    return String(current.card.pitch).split('').join('-');
  }, [current]);

  const handleSpeak = useCallback(async () => {
    if (!current) return;
    const text = String(current.card.front || '').trim();
    if (!text) return;
    if (!voicevox.isReady) {
      setSnack({ visible: true, message: 'Голос ещё загружается' });
      return;
    }
    try { await voicevox.speak(text); }
    catch { setSnack({ visible: true, message: 'Не удалось озвучить' }); }
  }, [current, voicevox]);

  const handleSelect = (option) => {
    if (selected !== null || !current) return;
    setSelected(option);
    const ok = option === current.correct;
    if (ok) setCorrectCount(c => c + 1);

    const durationMs = Date.now() - questionStartedAtRef.current;
    recordAttempt({
      sessionId: sessionIdRef.current,
      kanaId: current.card.id,
      kanaChar: current.card.front || null,
      kind: 'deck-quiz',
      result: ok ? 'correct' : 'wrong',
      durationMs,
      recognized: null,
    });
  };

  const handleNext = () => {
    if (idx + 1 >= questions.length) setFinished(true);
    else {
      setIdx(i => i + 1);
      setSelected(null);
      questionStartedAtRef.current = Date.now();
    }
  };

  const restart = async () => { await load(); };

  useEffect(() => {
    if (!finished || finishedSessionRef.current) return;
    finishedSessionRef.current = true;
    finishSession(sessionIdRef.current, {
      total: questions.length,
      good: correctCount,
      meta: { deck_id: deckId, deck_name: deck?.name || null },
    });
  }, [finished, correctCount, questions.length, deckId, deck]);

  const exitScreen = () => {
    if (from === 'deck' && router.canGoBack?.()) {
      router.back();
    } else if (router.canGoBack?.()) {
      router.back();
    } else {
      router.replace('/decks');
    }
  };

  if (loading) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={exitScreen} />
          <Appbar.Content title="Тест колоды" />
        </Appbar.Header>
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={exitScreen} />
          <Appbar.Content title="Тест колоды" />
        </Appbar.Header>
        <View style={styles.centerBox}>
          <MaterialCommunityIcons
            name="clipboard-alert-outline"
            size={64}
            color={theme.colors.onSurfaceVariant}
          />
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant, marginTop: 12, textAlign: 'center' }}
          >
            {error}
          </Text>
          <Button mode="outlined" onPress={exitScreen} style={{ marginTop: 16 }}>
            Назад
          </Button>
        </View>
      </View>
    );
  }

  if (finished) {
    const pct = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={exitScreen} />
          <Appbar.Content
            title="Результат"
            titleStyle={deck?.id === ALL_DECK_ID ? { color: theme.colors.tertiary } : undefined}
          />
        </Appbar.Header>
        <View style={[styles.centerBox, { paddingBottom: insets.bottom + 24 }]}>
          <Text variant="displaySmall" style={{ color: theme.colors.primary }}>
            {correctCount} / {questions.length}
          </Text>
          <Text variant="bodyMedium" style={styles.resultSub}>
            {pct === 100
              ? 'Идеально! Все правильно.'
              : pct >= 70
              ? 'Хороший результат!'
              : 'Есть над чем поработать.'}
          </Text>
          <Button
            mode="contained-tonal"
            icon="refresh"
            onPress={restart}
            style={styles.finishedBtn}
          >
            Ещё раз
          </Button>
          <Button mode="outlined" onPress={exitScreen} style={styles.finishedBtn}>
            {from === 'deck' ? 'К колоде' : 'Назад'}
          </Button>
        </View>
      </View>
    );
  }

  if (!current) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={exitScreen} />
          <Appbar.Content title="Тест колоды" />
        </Appbar.Header>
        <Text style={{ padding: 16 }}>Нет вопросов.</Text>
      </View>
    );
  }

  const progress = questions.length > 0 ? (idx + (isAnswered ? 1 : 0)) / questions.length : 0;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={exitScreen} />
        <Appbar.Content
          title="Тест колоды"
          subtitle={deck?.name}
          titleStyle={deck?.id === ALL_DECK_ID ? { color: theme.colors.tertiary } : undefined}
        />
      </Appbar.Header>

      <View style={styles.progressBlock}>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          Вопрос {idx + 1} из {questions.length}
        </Text>
        <ProgressBar progress={progress} style={styles.progressBar} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      >
        <Card style={styles.frontCard} mode="elevated">
          <Card.Content style={styles.frontInner}>
            <View style={styles.frontRow}>
              <Text style={styles.frontText} adjustsFontSizeToFit numberOfLines={2}>
                {current.card.front}
              </Text>
              <IconButton
                icon="volume-medium"
                size={28}
                onPress={handleSpeak}
                disabled={!voicevox.isReady}
                style={{ margin: 0, marginLeft: 8 }}
                accessibilityLabel="Озвучить"
              />
            </View>
            {current.card.katakana ? (
              <Text
                style={[styles.frontSecondary, { color: theme.colors.primary }]}
                numberOfLines={1}
              >
                {current.card.katakana}
              </Text>
            ) : null}
            {current.card.kanji ? (
              <Text
                style={[styles.frontSecondary, { color: theme.colors.onSurfaceVariant }]}
                numberOfLines={1}
              >
                {current.card.kanji}
              </Text>
            ) : null}
            {transcription ? (
              <Text
                variant="bodyMedium"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 8, textAlign: 'center' }}
              >
                {transcription}
              </Text>
            ) : null}
            {pitch ? (
              <Text
                variant="labelSmall"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 4, textAlign: 'center' }}
              >
                Тон: {pitch}
              </Text>
            ) : null}
          </Card.Content>
        </Card>

        <Text
          variant="bodyMedium"
          style={{ color: theme.colors.onSurfaceVariant, marginTop: 16, marginBottom: 8 }}
        >
          Выберите правильный перевод:
        </Text>

        <View style={styles.options}>
          {current.options.map((opt) => {
            const isSel = selected === opt;
            const isCorr = opt === current.correct;
            let bg = theme.colors.surface;
            let border = theme.colors.outlineVariant;
            let textColor = theme.colors.onSurface;

            if (isAnswered) {
              if (isCorr) {
                bg = '#4caf50';
                border = '#4caf50';
                textColor = '#ffffff';
              } else if (isSel) {
                bg = '#f44336';
                border = '#f44336';
                textColor = '#ffffff';
              }
            }

            return (
              <Pressable
                key={opt}
                onPress={() => handleSelect(opt)}
                disabled={isAnswered}
                style={[
                  styles.optionBtn,
                  { backgroundColor: bg, borderColor: border },
                ]}
              >
                <Text style={[styles.optionText, { color: textColor }]}>{opt}</Text>
              </Pressable>
            );
          })}
        </View>

        {isAnswered ? (
          <View style={styles.feedbackBlock}>
            <Text
              variant="titleLarge"
              style={{
                color: isCorrect ? '#4caf50' : '#f44336',
                textAlign: 'center',
                marginBottom: 12,
              }}
            >
              {isCorrect
                ? '✓ Правильно!'
                : `✗ Неправильно. Ответ: ${current.correct}`}
            </Text>
            <Button
              mode="contained-tonal"
              icon="arrow-right"
              onPress={handleNext}
              contentStyle={{ paddingVertical: 6 }}
            >
              {idx + 1 >= questions.length ? 'Показать результат' : 'Следующий вопрос'}
            </Button>
          </View>
        ) : null}
      </ScrollView>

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
  progressBlock: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  progressBar: { marginTop: 6, borderRadius: 4 },
  content: { padding: 16 },
  frontCard: { marginBottom: 4 },
  frontInner: { alignItems: 'center', paddingVertical: 24 },
  frontRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  frontText: { fontSize: 56, lineHeight: 68, textAlign: 'center', fontWeight: '500' },
  frontSecondary: { fontSize: 22, lineHeight: 28, textAlign: 'center', marginTop: 4 },
  options: { gap: 10, marginTop: 4 },
  optionBtn: {
    paddingVertical: 16, paddingHorizontal: 16,
    borderRadius: 12, borderWidth: 1, alignItems: 'center',
  },
  optionText: { fontSize: 17, fontWeight: '500', textAlign: 'center' },
  feedbackBlock: { marginTop: 20 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  resultSub: { textAlign: 'center', marginTop: 8, marginBottom: 24 },
  finishedBtn: { alignSelf: 'stretch', marginTop: 8 },
});