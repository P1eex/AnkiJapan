// app/stats.jsx
import { useCallback, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Appbar, Text, useTheme, ActivityIndicator, Card, ProgressBar,
  Divider, Button,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  getOverview, getRecentSessions, getPerCharWritingStats, getQuizStats,
  getDeckSrsOverview, getReviewsTrend, getUserDictStats, getActivityHeatmap,
} from '../src/stats';
import { getAchievementsSummary, TIER_INFO } from '../src/achievements';

const KIND_LABEL = {
  'writing-quiz': 'Тест письма',
  'reading-quiz': 'Тест чтения',
  'practice': 'Тренировка',
  'deck-quiz': 'Тест колоды',
  'deck-review': 'Повторение',
};

const KIND_ICON = {
  'writing-quiz': 'pencil',
  'reading-quiz': 'play-circle',
  'practice': 'gesture',
  'deck-quiz': 'clipboard-check-outline',
  'deck-review': 'repeat',
};

const RATING_LABEL = ['', 'Снова', 'Трудно', 'Хорошо', 'Легко'];
const RATING_COLOR = ['', '#f44336', '#ff9800', '#4caf50', '#2196f3'];

const INITIAL_CHARS = 10;
const HIDDEN_TAPS = 7;
const TAP_RESET_MS = 1500;

const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DOW_LABELS = ['пн', '', 'ср', '', 'пт', '', ''];

function fmtRelative(ts) {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ч назад`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} дн назад`;
  const dt = new Date(ts);
  return dt.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function pct(part, total) {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function plural(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ============ HEATMAP ============

const CELL = 10;
const CELL_GAP = 2;
const CELL_TOTAL = CELL + CELL_GAP;

function heatColor(count, max, primary, surfaceVariant) {
  if (count === 0) return surfaceVariant;
  if (max <= 0) return primary;
  const ratio = count / max;
  if (ratio < 0.25) return primary + '30';
  if (ratio < 0.5) return primary + '55';
  if (ratio < 0.75) return primary + '80';
  return primary;
}

function ActivityHeatmap({ data, days = 365, theme }) {
  const map = new Map();
  for (const row of data) map.set(row.d, row.c);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rangeStart = new Date(today);
  rangeStart.setDate(rangeStart.getDate() - (days - 1));

  // Сдвигаем к началу недели (пн)
  const startDow = (rangeStart.getDay() + 6) % 7;
  const gridStart = new Date(rangeStart);
  gridStart.setDate(gridStart.getDate() - startDow);

  const totalDays = Math.floor((today - gridStart) / 86400000) + 1;
  const numCols = Math.ceil(totalDays / 7);

  const cellByRC = new Map();
  let max = 0;
  let activeDays = 0;

  const cursor = new Date(gridStart);
  for (let i = 0; i < totalDays; i++) {
    const key = fmtDate(cursor);
    const count = map.get(key) || 0;
    if (count > max) max = count;
    if (count > 0) activeDays++;
    const row = (cursor.getDay() + 6) % 7;
    const col = Math.floor(i / 7);
    cellByRC.set(`${row}:${col}`, { key, count });
    cursor.setDate(cursor.getDate() + 1);
  }

  // Лейблы месяцев: первый столбец, где начинается новый месяц
  const monthLabels = [];
  let lastMonth = -1;
  for (let col = 0; col < numCols; col++) {
    // Первая ячейка этой колонки
    const cell = cellByRC.get(`0:${col}`);
    if (!cell) { monthLabels.push(null); continue; }
    const [y, m] = cell.key.split('-').map(Number);
    if (m !== lastMonth && (lastMonth === -1 || m !== lastMonth + 1 || y !== Number(cell.key.slice(0, 4)))) {
      // Показывать только первый день месяца
    }
    if (m !== lastMonth) {
      monthLabels.push(MONTHS_SHORT[m - 1]);
      lastMonth = m;
    } else {
      monthLabels.push(null);
    }
  }

  return (
    <View>
      <View style={{ flexDirection: 'row' }}>
        {/* Лейблы дней недели */}
        <View style={{ width: 20, marginRight: 4, paddingTop: 18 }}>
          {DOW_LABELS.map((l, i) => (
            <View key={i} style={{ height: CELL_TOTAL, justifyContent: 'center' }}>
              <Text style={{ fontSize: 8, color: theme.colors.onSurfaceVariant }}>{l}</Text>
            </View>
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            {/* Лейблы месяцев */}
            <View style={{ flexDirection: 'row', height: 16, marginBottom: 2 }}>
              {monthLabels.map((label, i) => (
                <View key={i} style={{ width: CELL_TOTAL }}>
                  {label ? (
                    <Text style={{ fontSize: 9, color: theme.colors.onSurfaceVariant }} numberOfLines={1}>
                      {label}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>

            {/* Сетка */}
            <View style={{ flexDirection: 'row' }}>
              {Array.from({ length: numCols }).map((_, col) => (
                <View key={col} style={{ marginRight: CELL_GAP }}>
                  {Array.from({ length: 7 }).map((_, row) => {
                    const cell = cellByRC.get(`${row}:${col}`);
                    return (
                      <View
                        key={row}
                        style={{
                          width: CELL,
                          height: CELL,
                          marginBottom: CELL_GAP,
                          borderRadius: 2,
                          backgroundColor: cell
                            ? heatColor(cell.count, max, theme.colors.primary, theme.colors.surfaceVariant)
                            : 'transparent',
                        }}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
        <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {activeDays} {plural(activeDays, 'день', 'дня', 'дней')} с занятиями
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginRight: 4 }}>меньше</Text>
          {[0, 0.2, 0.4, 0.7, 1].map((r, i) => (
            <View
              key={i}
              style={{
                width: CELL, height: CELL, borderRadius: 2,
                backgroundColor: r === 0
                  ? theme.colors.surfaceVariant
                  : r < 0.3 ? theme.colors.primary + '30'
                  : r < 0.5 ? theme.colors.primary + '55'
                  : r < 0.8 ? theme.colors.primary + '80'
                  : theme.colors.primary,
              }}
            />
          ))}
          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginLeft: 4 }}>больше</Text>
        </View>
      </View>
    </View>
  );
}

function TrendChart({ data, days = 30, theme }) {
  const map = new Map();
  for (const row of data) map.set(row.d, row.c);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const series = [];
  let max = 1;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const v = map.get(key) || 0;
    if (v > max) max = v;
    series.push({ key, v });
  }
  return (
    <View style={styles.trendChart}>
      {series.map((s, i) => {
        const h = s.v > 0 ? Math.max(4, Math.round((s.v / max) * 40)) : 2;
        const isToday = i === series.length - 1;
        return (
          <View key={s.key} style={styles.trendCol}>
            <View
              style={{
                height: h, width: 6, borderRadius: 2,
                backgroundColor: s.v > 0
                  ? (isToday ? theme.colors.tertiary : theme.colors.primary)
                  : theme.colors.outlineVariant,
              }}
            />
          </View>
        );
      })}
    </View>
  );
}

function KpiTile({ icon, label, value, sub, color, theme }) {
  return (
    <View style={[styles.kpiTile, { borderColor: theme.colors.outlineVariant, backgroundColor: theme.colors.surface }]}>
      <MaterialCommunityIcons name={icon} size={22} color={color || theme.colors.primary} />
      <Text variant="headlineSmall" style={{ color: color || theme.colors.primary, marginTop: 2 }}>
        {value}
      </Text>
      <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={1}>
        {label}
      </Text>
      {sub ? (
        <Text variant="labelSmall" style={{ color: theme.colors.outline, marginTop: 1 }} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

export default function StatsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [charStats, setCharStats] = useState([]);
  const [quizStats, setQuizStats] = useState({ reading: null, writing: null, deckQuiz: null });
  const [deckSrs, setDeckSrs] = useState(null);
  const [trend, setTrend] = useState([]);
  const [heatmap, setHeatmap] = useState([]);
  const [userDict, setUserDict] = useState({ userWords: 0, kanaLearned: 0 });
  const [achievements, setAchievements] = useState(null);
  const [showAllChars, setShowAllChars] = useState(false);

  const tapCountRef = useRef(0);
  const tapTimerRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [ov, list, chars, quizzes, dsrs, tr, ud, ach, hm] = await Promise.all([
      getOverview(),
      getRecentSessions(20),
      getPerCharWritingStats(),
      getQuizStats(),
      getDeckSrsOverview(),
      getReviewsTrend(30),
      getUserDictStats(),
      getAchievementsSummary(),
      getActivityHeatmap(365),
    ]);
    setOverview(ov);
    setSessions(list);
    setCharStats(chars);
    setQuizStats(quizzes);
    setDeckSrs(dsrs);
    setTrend(tr);
    setUserDict(ud);
    setAchievements(ach);
    setHeatmap(hm);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const handleTitleTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= HIDDEN_TAPS) {
      tapCountRef.current = 0;
      router.push('/hidden-analytics');
      return;
    }
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, TAP_RESET_MS);
  };

  if (loading || !overview) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={() => router.back()} />
          <Appbar.Content title="Статистика" />
        </Appbar.Header>
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  const kanaProgress = overview.kana.total > 0
    ? overview.kana.learned / overview.kana.total
    : 0;

  const readingAvg = quizStats.reading && quizStats.reading.total_questions > 0
    ? Math.round((quizStats.reading.total_good / quizStats.reading.total_questions) * 100)
    : null;
  const writingAvg = quizStats.writing && quizStats.writing.total_questions > 0
    ? Math.round((quizStats.writing.total_good / quizStats.writing.total_questions) * 100)
    : null;
  const deckQuizAvg = quizStats.deckQuiz && quizStats.deckQuiz.total_questions > 0
    ? Math.round((quizStats.deckQuiz.total_good / quizStats.deckQuiz.total_questions) * 100)
    : null;

  const attemptedChars = charStats.filter(c => c.attempts > 0);
  const visibleChars = showAllChars ? attemptedChars : attemptedChars.slice(0, INITIAL_CHARS);

  const retentionPct = deckSrs && deckSrs.retention.total > 0
    ? Math.round((deckSrs.retention.good / deckSrs.retention.total) * 100)
    : null;

  const totalTestAvg = (() => {
    const t = [
      quizStats.reading?.total_questions,
      quizStats.writing?.total_questions,
      quizStats.deckQuiz?.total_questions,
    ].filter(Boolean).reduce((a, b) => a + b, 0);
    const g = [
      quizStats.reading?.total_good,
      quizStats.writing?.total_good,
      quizStats.deckQuiz?.total_good,
    ].filter(v => v != null).reduce((a, b) => a + b, 0);
    return t > 0 ? Math.round((g / t) * 100) : null;
  })();

  const achTotal = achievements?.total || 0;
  const achEarned = achievements?.earned || 0;
  const achProgress = achTotal > 0 ? achEarned / achTotal : 0;
  const recentAch = (achievements?.earnedList || []).slice(0, 3);
  const nextAch = (achievements?.inProgress || []).slice(0, 3);

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Статистика" onPress={handleTitleTap} />
      </Appbar.Header>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>

        {/* Streak */}
        <Card style={styles.card} mode="contained">
          <Card.Content style={styles.streakRow}>
            <MaterialCommunityIcons name="fire" size={40} color={theme.colors.primary} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text variant="headlineSmall" style={{ color: theme.colors.primary }}>
                {overview.streak} {plural(overview.streak, 'день', 'дня', 'дней')} подряд
              </Text>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Всего занятий: {overview.sessionsTotal} · Тренировок письма: {overview.practice.count}
              </Text>
            </View>
          </Card.Content>
        </Card>

        {/* Heatmap активности */}
        <Card style={styles.card}>
          <Card.Title title="Активность за год" subtitle="количество занятий в день" />
          <Card.Content>
            <ActivityHeatmap data={heatmap} days={365} theme={theme} />
          </Card.Content>
        </Card>

        {/* Достижения */}
        <Card style={styles.card}>
          <Card.Title
            title="Достижения"
            subtitle={`${achEarned} из ${achTotal}`}
            right={(props) => (
              <Button
                compact mode="text"
                onPress={() => router.push('/achievements')}
                {...props}
              >
                Все
              </Button>
            )}
          />
          <Card.Content>
            <ProgressBar progress={achProgress} style={styles.progressBar} />
            <View style={{ marginTop: 12 }}>
              {recentAch.length > 0 ? (
                <>
                  <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 4 }}>
                    Недавние
                  </Text>
                  {recentAch.map(a => {
                    const tier = TIER_INFO[a.tier] || TIER_INFO.bronze;
                    return (
                      <View key={a.id} style={styles.achRow}>
                        <View style={[styles.achIcon, { backgroundColor: tier.color + '22' }]}>
                          <MaterialCommunityIcons name={a.icon} size={18} color={tier.color} />
                        </View>
                        <Text variant="bodySmall" style={{ flex: 1, marginLeft: 8 }} numberOfLines={1}>
                          {a.title}
                        </Text>
                        <MaterialCommunityIcons name="check-circle" size={16} color={tier.color} />
                      </View>
                    );
                  })}
                </>
              ) : (
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Пока нет полученных. Начни заниматься!
                </Text>
              )}

              {nextAch.length > 0 ? (
                <>
                  <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 10, marginBottom: 4 }}>
                    Ближайшие к завершению
                  </Text>
                  {nextAch.map(a => {
                    const tier = TIER_INFO[a.tier] || TIER_INFO.bronze;
                    return (
                      <Pressable
                        key={a.id}
                        onPress={() => router.push('/achievements')}
                        style={styles.achRow}
                      >
                        <View style={[styles.achIcon, { backgroundColor: tier.color + '22' }]}>
                          <MaterialCommunityIcons name={a.icon} size={18} color={tier.color} />
                        </View>
                        <View style={{ flex: 1, marginLeft: 8 }}>
                          <Text variant="bodySmall" numberOfLines={1}>{a.title}</Text>
                          <ProgressBar
                            progress={a.progress}
                            color={tier.color}
                            style={{ marginTop: 3, height: 4, borderRadius: 2 }}
                          />
                        </View>
                        <Text variant="labelSmall" style={{ color: tier.color, fontWeight: '600', marginLeft: 8 }}>
                          {Math.round(a.progress * 100)}%
                        </Text>
                      </Pressable>
                    );
                  })}
                </>
              ) : null}
            </View>
          </Card.Content>
        </Card>

        {/* KPI 2x2 */}
        <View style={styles.kpiGrid}>
          <KpiTile
            icon="grid"
            label="Кана изучено"
            value={`${overview.kana.learned}/${overview.kana.total}`}
            sub={`${Math.round(kanaProgress * 100)}%`}
            theme={theme}
          />
          <KpiTile
            icon="cards"
            label="Карточек"
            value={deckSrs?.cards.total || 0}
            sub={`${deckSrs?.cards.due || 0} к повторению`}
            color={theme.colors.tertiary}
            theme={theme}
          />
          <KpiTile
            icon="notebook-outline"
            label="Своих слов"
            value={userDict.userWords}
            sub="в словаре"
            theme={theme}
          />
          <KpiTile
            icon="clipboard-check-outline"
            label="Средний тест"
            value={totalTestAvg != null ? `${totalTestAvg}%` : '—'}
            sub="по всем тестам"
            color="#4caf50"
            theme={theme}
          />
        </View>

        {/* Прогресс каны */}
        <Card style={styles.card}>
          <Card.Title title="Прогресс по кане" />
          <Card.Content>
            <Text variant="bodyMedium">
              Изучено: {overview.kana.learned} / {overview.kana.total}
            </Text>
            <ProgressBar progress={kanaProgress} style={styles.progressBar} />
            {overview.kana.byType.map(t => {
              const total = t.total || 0;
              const learned = t.learned || 0;
              const p = total > 0 ? learned / total : 0;
              return (
                <View key={t.type} style={{ marginTop: 10 }}>
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {t.type === 'hiragana' ? 'Хирагана' : 'Катакана'}: {learned} / {total}
                  </Text>
                  <ProgressBar progress={p} style={styles.subProgress} />
                </View>
              );
            })}
          </Card.Content>
        </Card>

        {/* SRS */}
        <Card style={styles.card}>
          <Card.Title
            title="Колоды и SRS"
            subtitle={`${deckSrs?.decks || 0} ${plural(deckSrs?.decks || 0, 'колода', 'колоды', 'колод')}`}
          />
          <Card.Content>
            <View style={styles.srsRow}>
              <View style={styles.srsBox}>
                <Text variant="headlineSmall" style={{ color: theme.colors.primary }}>
                  {deckSrs?.cards.new || 0}
                </Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>новых</Text>
              </View>
              <View style={styles.srsBox}>
                <Text
                  variant="headlineSmall"
                  style={{ color: (deckSrs?.cards.due || 0) > 0 ? theme.colors.tertiary : theme.colors.onSurface }}
                >
                  {deckSrs?.cards.due || 0}
                </Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>к повторению</Text>
              </View>
              <View style={styles.srsBox}>
                <Text variant="headlineSmall">{deckSrs?.cards.review || 0}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>в обороте</Text>
              </View>
              <View style={styles.srsBox}>
                <Text variant="headlineSmall">{deckSrs?.cards.learning || 0}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>учится</Text>
              </View>
            </View>

            <Divider style={{ marginVertical: 10 }} />

            <View style={styles.statLine}>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>Всего повторений</Text>
              <Text variant="bodyMedium">
                {deckSrs?.reviews.total || 0}
                {(deckSrs?.reviews.today || 0) > 0 ? ` · сегодня ${deckSrs.reviews.today}` : ''}
              </Text>
            </View>
            <View style={styles.statLine}>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>Retention</Text>
              <Text variant="bodyMedium" style={{
                color: retentionPct == null ? theme.colors.onSurface
                  : retentionPct >= 85 ? '#4caf50'
                  : retentionPct >= 70 ? '#ff9800' : '#f44336',
                fontWeight: '600',
              }}>
                {retentionPct != null ? `${retentionPct}%` : '—'}
              </Text>
            </View>

            {(deckSrs?.ratingDist?.length || 0) > 0 ? (
              <>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 10, marginBottom: 4 }}>
                  Оценки
                </Text>
                <View style={styles.ratingRow}>
                  {[1, 2, 3, 4].map(r => {
                    const found = deckSrs.ratingDist.find(x => x.rating === r);
                    const c = found?.c || 0;
                    return (
                      <View key={r} style={[styles.ratingChip, { borderColor: RATING_COLOR[r] }]}>
                        <Text style={{ color: RATING_COLOR[r], fontSize: 12, fontWeight: '600' }}>
                          {RATING_LABEL[r]}
                        </Text>
                        <Text style={{ color: RATING_COLOR[r], fontSize: 14, fontWeight: '700' }}>{c}</Text>
                      </View>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 14, marginBottom: 6 }}>
              Повторения за 30 дней
            </Text>
            <TrendChart data={trend} days={30} theme={theme} />
          </Card.Content>
        </Card>

        {/* Тесты */}
        <Card style={styles.card}>
          <Card.Title title="Тесты" />
          <Card.Content>
            <View style={styles.testGrid}>
              <View style={styles.testCol}>
                <MaterialCommunityIcons name="play-circle" size={22} color={theme.colors.primary} />
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>Чтение</Text>
                <Text variant="titleLarge">{quizStats.reading?.count || 0}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {readingAvg != null ? `${readingAvg}%` : '—'}
                </Text>
              </View>
              <View style={styles.testCol}>
                <MaterialCommunityIcons name="pencil" size={22} color={theme.colors.primary} />
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>Письмо</Text>
                <Text variant="titleLarge">{quizStats.writing?.count || 0}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {writingAvg != null ? `${writingAvg}%` : '—'}
                </Text>
              </View>
              <View style={styles.testCol}>
                <MaterialCommunityIcons name="clipboard-check-outline" size={22} color={theme.colors.tertiary} />
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>Колоды</Text>
                <Text variant="titleLarge">{quizStats.deckQuiz?.count || 0}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {deckQuizAvg != null ? `${deckQuizAvg}%` : '—'}
                </Text>
              </View>
            </View>
          </Card.Content>
        </Card>

        {/* Письмо по символам */}
        <Card style={styles.card}>
          <Card.Title
            title="Письмо по символам"
            subtitle={`${attemptedChars.length} из ${charStats.length} символов отработано`}
          />
          <Card.Content>
            {attemptedChars.length === 0 ? (
              <Text style={{ color: theme.colors.onSurfaceVariant }}>
                Пока нет данных — пройди тест или тренировку написания.
              </Text>
            ) : (
              <>
                {visibleChars.map(c => {
                  const total = c.excellent + c.close + c.bad + c.errors;
                  const good = c.excellent + c.close;
                  const goodPct = pct(good, total);
                  return (
                    <View key={c.kana_char} style={styles.charRow}>
                      <View style={styles.charBox}>
                        <Text style={styles.charChar}>{c.kana_char}</Text>
                        <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                          {c.romaji}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.charTopRow}>
                          <Text variant="bodySmall">
                            {c.attempts} {plural(c.attempts, 'попытка', 'попытки', 'попыток')}
                          </Text>
                          <Text
                            variant="labelSmall"
                            style={{
                              color: goodPct >= 70 ? '#4caf50' : goodPct >= 40 ? '#ff9800' : '#f44336',
                              fontWeight: '600',
                            }}
                          >
                            {goodPct}% успешных
                          </Text>
                        </View>
                        <View style={styles.charIconsRow}>
                          <Text style={styles.charIconText}>✅ {c.excellent}</Text>
                          <Text style={[styles.charIconText, { color: '#ff9800' }]}>⚠️ {c.close}</Text>
                          <Text style={[styles.charIconText, { color: '#f44336' }]}>❌ {c.bad}</Text>
                          {c.errors > 0 && (
                            <Text style={[styles.charIconText, { color: theme.colors.error }]}>
                              × {c.errors}
                            </Text>
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })}
                {attemptedChars.length > INITIAL_CHARS && (
                  <Button
                    mode="text"
                    icon={showAllChars ? 'chevron-up' : 'chevron-down'}
                    onPress={() => setShowAllChars(v => !v)}
                    style={{ marginTop: 8 }}
                  >
                    {showAllChars ? 'Свернуть' : `Показать все (${attemptedChars.length})`}
                  </Button>
                )}
              </>
            )}
          </Card.Content>
        </Card>

        {/* Последние */}
        <Text variant="titleMedium" style={styles.sectionTitle}>Последние заходы</Text>
        {sessions.length === 0 ? (
          <Text style={{ color: theme.colors.onSurfaceVariant }}>
            Пока пусто — пройди тест или урок.
          </Text>
        ) : (
          sessions.slice(0, 10).map(s => {
            let summary = '';
            if (s.kind === 'writing-quiz') {
              summary = `✅ ${s.excellent || 0} · ⚠️ ${s.close || 0} · ❌ ${s.bad || 0}`;
            } else if (s.kind === 'reading-quiz' || s.kind === 'deck-quiz') {
              summary = `${s.good || 0} / ${s.total || 0}`;
            } else if (s.kind === 'practice') {
              summary = s.errors ? 'с ошибками' : 'ок';
            } else if (s.kind === 'deck-review') {
              summary = `${s.good || 0} / ${s.total || 0}`;
            }
            return (
              <View
                key={s.id}
                style={[styles.sessionRow, { borderColor: theme.colors.outlineVariant }]}
              >
                <MaterialCommunityIcons
                  name={KIND_ICON[s.kind] || 'circle'}
                  size={22}
                  color={theme.colors.primary}
                />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text variant="bodyMedium">{KIND_LABEL[s.kind] || s.kind}</Text>
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {summary} · {fmtRelative(s.started_at)}
                  </Text>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16 },
  card: { marginBottom: 12 },
  progressBar: { marginTop: 8, borderRadius: 4 },
  subProgress: { marginTop: 4, borderRadius: 4, height: 6 },
  streakRow: { flexDirection: 'row', alignItems: 'center' },
  sectionTitle: { marginTop: 8, marginBottom: 8 },
  sessionRow: {
    flexDirection: 'row', alignItems: 'center',
    padding: 12, borderRadius: 8, borderWidth: 1, marginBottom: 8,
  },
  statLine: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 3,
  },
  kpiGrid: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between',
    gap: 8, marginBottom: 12,
  },
  kpiTile: {
    width: '48.5%', paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: 12, borderWidth: 1, marginBottom: 8,
  },
  srsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  srsBox: { alignItems: 'center', flex: 1 },
  ratingRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  ratingChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, borderWidth: 1,
  },
  trendChart: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between',
    height: 44, paddingHorizontal: 2,
  },
  trendCol: { flex: 1, alignItems: 'center' },
  testGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  testCol: { flex: 1, alignItems: 'center' },
  charRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128,128,128,0.2)',
  },
  charBox: { width: 56, alignItems: 'center', marginRight: 12 },
  charChar: { fontSize: 28, lineHeight: 34 },
  charTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  charIconsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2, flexWrap: 'wrap' },
  charIconText: { fontSize: 12, marginRight: 8 },
  achRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  achIcon: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
});