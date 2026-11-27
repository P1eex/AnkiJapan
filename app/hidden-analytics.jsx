// app/hidden-analytics.jsx
import { useCallback, useState } from 'react';
import { View, ScrollView, StyleSheet, Clipboard } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Appbar, Text, useTheme, ActivityIndicator, Card, Divider, Button,
  Snackbar, IconButton, Dialog, Portal,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getHiddenAnalytics } from '../src/stats';
import {
  checkAchievements, getAchievementsState,
  resetAchievement, resetAllAchievements,
  ACHIEVEMENTS, TIER_INFO, CATEGORY_LABEL,
} from '../src/achievements';

function fmtMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} мс`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} с`;
  const m = Math.floor(s / 60);
  const rs = Math.round(s % 60);
  return `${m}м ${rs}с`;
}

function fmtBytes(b) {
  if (!b) return '0';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}

export default function HiddenAnalyticsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState(null);
  const [ach, setAch] = useState([]);
  const [loading, setLoading] = useState(true);
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [checkingAch, setCheckingAch] = useState(false);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetAllOpen, setResetAllOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, a] = await Promise.all([
        getHiddenAnalytics(),
        getAchievementsState(),
      ]);
      setData(d);
      setAch(a);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const exportJson = () => {
    if (!data) return;
    try {
      const text = JSON.stringify({ analytics: data, achievements: ach }, null, 2);
      Clipboard.setString(text);
      setSnack({ visible: true, message: 'JSON скопирован в буфер обмена' });
    } catch {
      setSnack({ visible: true, message: 'Не удалось скопировать' });
    }
  };

  const checkAchNow = async () => {
    setCheckingAch(true);
    try {
      const newOnes = await checkAchievements();
      const state = await getAchievementsState();
      setAch(state);
      const earned = state.filter(a => a.earned).length;
      if (newOnes.length > 0) {
        setSnack({
          visible: true,
          message: `Новых: ${newOnes.length} (${newOnes.map(a => a.title).join(', ')}). Всего: ${earned}/${state.length}`,
        });
      } else {
        setSnack({
          visible: true,
          message: `Новых нет. Уже получено: ${earned}/${state.length}`,
        });
      }
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Ошибка') });
    } finally {
      setCheckingAch(false);
    }
  };

  const doResetOne = async () => {
    if (!resetTarget) return;
    try {
      await resetAchievement(resetTarget.id);
      setResetTarget(null);
      const state = await getAchievementsState();
      setAch(state);
      setSnack({ visible: true, message: `Сброшено: ${resetTarget.title}` });
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Ошибка') });
    }
  };

  const doResetAll = async () => {
    try {
      await resetAllAchievements();
      setResetAllOpen(false);
      const state = await getAchievementsState();
      setAch(state);
      setSnack({ visible: true, message: 'Все достижения сброшены' });
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Ошибка') });
    }
  };

  const earnedCount = ach.filter(a => a.earned).length;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Аналитика (dev)" subtitle="Скрытая статистика" />
        <Appbar.Action icon="download" onPress={exportJson} disabled={!data} />
        <Appbar.Action icon="refresh" onPress={load} />
      </Appbar.Header>

      {loading || !data ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>

          {/* Достижения — управление */}
          <Card style={styles.card} mode="contained">
            <Card.Title
              title="Достижения"
              subtitle={`Получено: ${earnedCount} из ${ACHIEVEMENTS.length}`}
            />
            <Card.Content>
              <Button
                mode="contained-tonal"
                icon="trophy"
                onPress={checkAchNow}
                loading={checkingAch}
                disabled={checkingAch}
                style={{ marginBottom: 8 }}
              >
                Проверить достижения сейчас
              </Button>
              <Button
                mode="text"
                icon="restore"
                onPress={() => setResetAllOpen(true)}
                textColor={theme.colors.error}
              >
                Сбросить все достижения (тест)
              </Button>
              <Text
                variant="labelSmall"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}
              >
                «Сбросить все» удалит записи из таблицы `achievements`. Следующая проверка заново
                выдаст те, метрики которых уже достигнуты — увидишь очередь тостов.
              </Text>
            </Card.Content>
          </Card>

          {/* Список всех достижений с прогрессом */}
          <Card style={styles.card}>
            <Card.Title title="Все достижения" subtitle="с прогрессом" />
            <Card.Content>
              {ach.length === 0 ? (
                <Text style={{ color: theme.colors.onSurfaceVariant }}>Нет данных</Text>
              ) : (
                ach.map(a => {
                  const tier = TIER_INFO[a.tier] || TIER_INFO.bronze;
                  return (
                    <View
                      key={a.id}
                      style={[
                        styles.achRow,
                        {
                          borderColor: a.earned ? tier.color : theme.colors.outlineVariant,
                          backgroundColor: a.earned ? tier.color + '11' : 'transparent',
                        },
                      ]}
                    >
                      <View style={[
                        styles.achIcon,
                        { backgroundColor: tier.color + '22' },
                      ]}>
                        <MaterialCommunityIcons
                          name={a.icon}
                          size={18}
                          color={tier.color}
                        />
                      </View>
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Text
                            variant="bodySmall"
                            style={{ flex: 1, fontWeight: a.earned ? '700' : '400' }}
                            numberOfLines={1}
                          >
                            {a.title}
                          </Text>
                          {a.earned ? (
                            <MaterialCommunityIcons
                              name="check-circle"
                              size={14}
                              color={tier.color}
                            />
                          ) : null}
                        </View>
                        <Text
                          variant="labelSmall"
                          style={{ color: theme.colors.onSurfaceVariant }}
                          numberOfLines={1}
                        >
                          {a.earned
                            ? `${tier.label} · ${fmtDate(a.earned_at)}`
                            : `${CATEGORY_LABEL[a.category] || a.category} · ${a.current}/${a.target} (${Math.round((a.progress || 0) * 100)}%)`}
                        </Text>
                      </View>
                      {a.earned ? (
                        <IconButton
                          icon="restore"
                          size={16}
                          iconColor={theme.colors.error}
                          onPress={() => setResetTarget(a)}
                          style={{ margin: 0 }}
                        />
                      ) : (
                        <Text
                          variant="labelSmall"
                          style={{ color: tier.color, fontWeight: '700', marginLeft: 6 }}
                        >
                          {Math.round((a.progress || 0) * 100)}%
                        </Text>
                      )}
                    </View>
                  );
                })
              )}
            </Card.Content>
          </Card>

          {/* Сводка */}
          <Card style={styles.card} mode="contained">
            <Card.Title title="Сводка БД" />
            <Card.Content>
              <View style={styles.row}>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>DB</Text>
                <Text variant="bodyMedium">{fmtBytes(data.dbSize)}</Text>
              </View>
              <Divider style={{ marginVertical: 6 }} />
              <View style={styles.row}>
                <Text variant="bodySmall">sessions</Text>
                <Text variant="bodyMedium">{data.counts.sessions || 0}</Text>
              </View>
              <View style={styles.row}>
                <Text variant="bodySmall">attempts</Text>
                <Text variant="bodyMedium">{data.counts.attempts || 0}</Text>
              </View>
              <View style={styles.row}>
                <Text variant="bodySmall">events</Text>
                <Text variant="bodyMedium">{data.counts.events || 0}</Text>
              </View>
              <View style={styles.row}>
                <Text variant="bodySmall">decks</Text>
                <Text variant="bodyMedium">{data.counts.decks || 0}</Text>
              </View>
              <View style={styles.row}>
                <Text variant="bodySmall">cards</Text>
                <Text variant="bodyMedium">{data.counts.cards || 0}</Text>
              </View>
              <View style={styles.row}>
                <Text variant="bodySmall">reviews</Text>
                <Text variant="bodyMedium">{data.counts.reviews || 0}</Text>
              </View>
              <View style={styles.row}>
                <Text variant="bodySmall">user_words</Text>
                <Text variant="bodyMedium">{data.counts.user_words || 0}</Text>
              </View>
            </Card.Content>
          </Card>

          {/* Events */}
          <Card style={styles.card}>
            <Card.Title title="События (events)" />
            <Card.Content>
              {data.events.length === 0 ? (
                <Text style={{ color: theme.colors.onSurfaceVariant }}>Нет событий</Text>
              ) : (
                data.events.map(e => (
                  <View key={e.type} style={styles.row}>
                    <Text variant="bodySmall" style={{ flex: 1 }}>{e.type}</Text>
                    <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {e.c}
                    </Text>
                  </View>
                ))
              )}
            </Card.Content>
          </Card>

          {/* Длительности сессий */}
          <Card style={styles.card}>
            <Card.Title title="Длительность сессий" />
            <Card.Content>
              {data.sessionDurations.length === 0 ? (
                <Text style={{ color: theme.colors.onSurfaceVariant }}>Нет данных</Text>
              ) : (
                data.sessionDurations.map(s => (
                  <View key={s.kind} style={{ marginBottom: 8 }}>
                    <Text variant="bodySmall" style={{ fontWeight: '600' }}>{s.kind}</Text>
                    <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {s.count} · avg {fmtMs(s.avg_ms)} · min {fmtMs(s.min_ms)} · max {fmtMs(s.max_ms)}
                    </Text>
                  </View>
                ))
              )}
            </Card.Content>
          </Card>

          {/* SRS retention */}
          <Card style={styles.card}>
            <Card.Title title="SRS retention по стабильности" />
            <Card.Content>
              {data.srsRetention.length === 0 ? (
                <Text style={{ color: theme.colors.onSurfaceVariant }}>Нет данных</Text>
              ) : (
                data.srsRetention.map(b => {
                  const rp = b.reviews > 0 ? Math.round((b.good / b.reviews) * 100) : 0;
                  return (
                    <View key={b.bucket} style={styles.row}>
                      <Text variant="bodySmall" style={{ flex: 1 }}>{b.bucket}</Text>
                      <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, marginRight: 8 }}>
                        {b.reviews} rev
                      </Text>
                      <Text
                        variant="labelSmall"
                        style={{
                          color: rp >= 85 ? '#4caf50' : rp >= 70 ? '#ff9800' : '#f44336',
                          fontWeight: '600',
                        }}
                      >
                        {rp}%
                      </Text>
                    </View>
                  );
                })
              )}
            </Card.Content>
          </Card>

          <Button
            mode="outlined"
            icon="download"
            onPress={exportJson}
            style={{ marginTop: 4 }}
          >
            Скопировать всё как JSON
          </Button>
        </ScrollView>
      )}

      <Snackbar
        visible={snack.visible}
        onDismiss={() => setSnack({ visible: false, message: '' })}
        duration={3500}
      >
        {snack.message}
      </Snackbar>

      {/* Сброс одного */}
      <Portal>
        <Dialog visible={resetTarget !== null} onDismiss={() => setResetTarget(null)}>
          <Dialog.Title>Сбросить достижение?</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyMedium">
              «{resetTarget?.title}» будет удалено из БД. При следующей проверке (checkAchievements)
              оно выдастся заново, если метрика всё ещё дотягивает.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setResetTarget(null)}>Отмена</Button>
            <Button onPress={doResetOne} textColor={theme.colors.error}>Сбросить</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      {/* Сброс всех */}
      <Portal>
        <Dialog visible={resetAllOpen} onDismiss={() => setResetAllOpen(false)}>
          <Dialog.Title>Сбросить ВСЕ достижения?</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyMedium">
              Все {earnedCount} записей будут удалены. Следующая проверка заново выдаст все,
              чьи метрики достигнуты — увидишь длинную очередь тостов.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setResetAllOpen(false)}>Отмена</Button>
            <Button onPress={doResetAll} textColor={theme.colors.error}>Сбросить все</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16 },
  card: { marginBottom: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  achRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  achIcon: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
});