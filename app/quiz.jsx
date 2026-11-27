// app/quiz.jsx
import { useEffect, useRef, useState, useCallback } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  Appbar, Text, Button, useTheme, ActivityIndicator,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDb } from '../src/db';
import { startSession, finishSession, recordAttempt } from '../src/stats';

const DEFAULT_LIMIT = 10;
const OPTIONS_PER_QUESTION = 4;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function QuizScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { type, ids, limit } = useLocalSearchParams();

  // limit=all — не обрезать до 10; иначе 10
  const questionLimit = limit === 'all' ? Infinity : DEFAULT_LIMIT;

  const [correctPool, setCorrectPool] = useState([]);
  const [distractorPool, setDistractorPool] = useState([]);

  const [questions, setQuestions] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selected, setSelected] = useState(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(true);

  const sessionIdRef = useRef(null);
  const questionStartedAtRef = useRef(null);
  const finishedSessionRef = useRef(false);

  const buildQuiz = useCallback((correct, distractors, maxQuestions) => {
    if (correct.length === 0) return [];
    const pool = shuffle(correct);
    const count = Math.min(maxQuestions, pool.length);
    const result = [];
    for (let i = 0; i < count; i++) {
      const c = pool[i];
      const others = distractors.filter(k => k.id !== c.id);
      const distractorsForQ = shuffle(others).slice(0, OPTIONS_PER_QUESTION - 1);
      if (distractorsForQ.length < OPTIONS_PER_QUESTION - 1) continue;
      const options = shuffle([c, ...distractorsForQ]);
      result.push({ correct: c, options });
    }
    return result;
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const db = await getDb();

      let correct = [];
      let distractors = [];

      if (ids) {
        const idArray = String(ids).split(',').filter(Boolean);
        if (idArray.length === 0) {
          setCorrectPool([]);
          setDistractorPool([]);
          setQuestions([]);
          setLoading(false);
          return;
        }
        const placeholders = idArray.map(() => '?').join(',');
        correct = await db.getAllAsync(
          `SELECT * FROM kana WHERE id IN (${placeholders})`,
          idArray
        );
        const detectedType = correct[0]?.type;
        if (detectedType) {
          distractors = await db.getAllAsync(
            'SELECT * FROM kana WHERE type = ?',
            [detectedType]
          );
        } else {
          distractors = correct;
        }
      } else {
        const sql = type
          ? 'SELECT * FROM kana WHERE type = ?'
          : 'SELECT * FROM kana';
        correct = type
          ? await db.getAllAsync(sql, [type])
          : await db.getAllAsync(sql);
        distractors = correct;
      }

      setCorrectPool(correct);
      setDistractorPool(distractors);

      const built = buildQuiz(correct, distractors, questionLimit);
      setQuestions(built);

      if (built.length > 0) {
        sessionIdRef.current = await startSession('reading-quiz', {
          type: type || null,
          ids: ids || null,
          limit: limit || null,
          size: built.length,
        });
        questionStartedAtRef.current = Date.now();
      } else {
        sessionIdRef.current = null;
      }

      setLoading(false);
    })();
  }, [type, ids, limit, questionLimit, buildQuiz]);

  const current = questions[currentIdx];

  const handleSelect = (option) => {
    if (selected !== null || !current) return;
    setSelected(option.id);
    const isCorrect = option.id === current.correct.id;
    if (isCorrect) setCorrectCount(c => c + 1);

    const durationMs = Date.now() - (questionStartedAtRef.current || Date.now());
    recordAttempt({
      sessionId: sessionIdRef.current,
      kanaId: current.correct.id,
      kanaChar: current.correct.char,
      kind: 'reading',
      result: isCorrect ? 'correct' : 'wrong',
      durationMs,
      recognized: null,
    });
  };

  const handleNext = () => {
    if (currentIdx + 1 >= questions.length) {
      setFinished(true);
    } else {
      setCurrentIdx(i => i + 1);
      setSelected(null);
      questionStartedAtRef.current = Date.now();
    }
  };

  const handleRestart = async () => {
    const built = buildQuiz(correctPool, distractorPool, questionLimit);
    setQuestions(built);
    setCurrentIdx(0);
    setSelected(null);
    setCorrectCount(0);
    setFinished(false);
    finishedSessionRef.current = false;

    sessionIdRef.current = await startSession('reading-quiz', {
      type: type || null,
      ids: ids || null,
      limit: limit || null,
      size: built.length,
      restart: true,
    });
    questionStartedAtRef.current = Date.now();
  };

  useEffect(() => {
    if (!finished || finishedSessionRef.current) return;
    finishedSessionRef.current = true;
    finishSession(sessionIdRef.current, {
      total: questions.length,
      good: correctCount,
    });
  }, [finished, correctCount, questions.length]);

  const isAnswerCorrect =
    selected !== null && current && selected === current.correct.id;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Проверка знаний" />
      </Appbar.Header>

      {loading ? (
        <ActivityIndicator style={styles.loader} />
      ) : questions.length === 0 ? (
        <Text style={styles.message}>
          {ids
            ? `Недостаточно символов для теста (нужно минимум ${OPTIONS_PER_QUESTION}).`
            : 'Недостаточно символов для теста.'}
        </Text>
      ) : finished ? (
        <View style={[styles.finished, { paddingBottom: insets.bottom + 16 }]}>
          <Text variant="headlineMedium">Результат</Text>
          <Text
            variant="displayMedium"
            style={{ color: theme.colors.primary, marginVertical: 16 }}
          >
            {correctCount} / {questions.length}
          </Text>
          <Text variant="bodyLarge" style={styles.resultMessage}>
            {correctCount === questions.length
              ? 'Идеально! Все правильно.'
              : correctCount >= questions.length * 0.7
              ? 'Хороший результат!'
              : 'Есть над чем поработать.'}
          </Text>
          <Button
            mode="contained"
            icon="refresh"
            onPress={handleRestart}
            style={styles.actionButton}
          >
            Ещё раз
          </Button>
          <Button
            mode="outlined"
            onPress={() => router.back()}
            style={styles.actionButton}
          >
            Закрыть
          </Button>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 16 }]}
        >
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            Вопрос {currentIdx + 1} из {questions.length}
          </Text>

          <View
            style={[
              styles.questionCard,
              { backgroundColor: theme.colors.surfaceVariant },
            ]}
          >
            <Text
              style={[
                styles.questionChar,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {current.correct.char}
            </Text>
          </View>

          <View style={styles.options}>
            {current.options.map((opt) => {
              const isSel = selected === opt.id;
              const isCorr = opt.id === current.correct.id;
              let bg = theme.colors.surface;
              let border = theme.colors.outlineVariant;
              let textColor = theme.colors.onSurface;

              if (selected !== null) {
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
                  key={opt.id}
                  onPress={() => handleSelect(opt)}
                  style={[
                    styles.optionButton,
                    { backgroundColor: bg, borderColor: border },
                  ]}
                >
                  <Text style={[styles.optionText, { color: textColor }]}>
                    {opt.romaji}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {selected !== null && (
            <View style={styles.feedbackBlock}>
              <Text
                variant="titleLarge"
                style={{
                  color: isAnswerCorrect ? '#4caf50' : '#f44336',
                  textAlign: 'center',
                  marginBottom: 16,
                }}
              >
                {isAnswerCorrect
                  ? '✓ Правильно!'
                  : `✗ Неправильно. Ответ: ${current.correct.romaji}`}
              </Text>
              <Button mode="contained" onPress={handleNext}>
                {currentIdx + 1 >= questions.length
                  ? 'Показать результат'
                  : 'Следующий вопрос'}
              </Button>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loader: { marginTop: 32 },
  message: { padding: 16, textAlign: 'center' },
  content: { padding: 16 },
  questionCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    borderRadius: 16,
    marginTop: 12,
    marginBottom: 24,
  },
  questionChar: { fontSize: 120, lineHeight: 140 },
  options: { gap: 12 },
  optionButton: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  optionText: { fontSize: 20, fontWeight: '500' },
  feedbackBlock: { marginTop: 24 },
  finished: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  resultMessage: { textAlign: 'center', marginBottom: 24 },
  actionButton: { marginTop: 8, alignSelf: 'stretch' },
});