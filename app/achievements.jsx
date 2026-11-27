// app/achievements.jsx
import { useCallback, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Appbar, Text, useTheme, ActivityIndicator, ProgressBar, Divider, Chip,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  getAchievementsState, ACHIEVEMENTS, CATEGORY_LABEL, TIER_INFO,
} from '../src/achievements';

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'earned', label: 'Полученные' },
  { id: 'progress', label: 'В процессе' },
  { id: 'locked', label: 'Закрытые' },
];

export default function AchievementsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await getAchievementsState()); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    if (filter === 'earned') return items.filter(a => a.earned);
    if (filter === 'progress') return items.filter(a => !a.earned && a.current > 0);
    if (filter === 'locked') return items.filter(a => !a.earned && a.current === 0);
    return items;
  }, [items, filter]);

  // Группировка по категориям с сохранением порядка
  const groups = useMemo(() => {
    const map = new Map();
    for (const a of filtered) {
      if (!map.has(a.category)) map.set(a.category, []);
      map.get(a.category).push(a);
    }
    return Array.from(map.entries()).map(([cat, list]) => ({
      category: cat,
      list: list.sort((x, y) => {
        // Полученные сначала, потом по прогрессу
        if (x.earned !== y.earned) return x.earned ? -1 : 1;
        return (y.progress || 0) - (x.progress || 0);
      }),
    }));
  }, [filtered]);

  const earnedCount = items.filter(a => a.earned).length;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content
          title="Достижения"
          subtitle={`${earnedCount} из ${ACHIEVEMENTS.length}`}
        />
      </Appbar.Header>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          stickyHeaderIndices={[0]}
        >
          <View style={[styles.filterBar, { backgroundColor: theme.colors.background }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {FILTERS.map(f => (
                  <Chip
                    key={f.id}
                    selected={filter === f.id}
                    onPress={() => setFilter(f.id)}
                    style={{ height: 32 }}
                    showSelectedCheck={false}
                  >
                    {f.label}
                  </Chip>
                ))}
              </View>
            </ScrollView>
          </View>

          {groups.length === 0 ? (
            <View style={styles.empty}>
              <MaterialCommunityIcons
                name="trophy-outline"
                size={64}
                color={theme.colors.onSurfaceVariant}
              />
              <Text
                variant="bodyMedium"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 8, textAlign: 'center' }}
              >
                Пока ничего нет в этой категории
              </Text>
            </View>
          ) : (
            groups.map(g => (
              <View key={g.category} style={styles.group}>
                <Text variant="titleSmall" style={styles.groupTitle}>
                  {CATEGORY_LABEL[g.category] || g.category}
                  <Text style={{ color: theme.colors.onSurfaceVariant, fontWeight: '400' }}>
                    {' · '}{g.list.length}
                  </Text>
                </Text>
                {g.list.map(a => {
                  const tier = TIER_INFO[a.tier] || TIER_INFO.bronze;
                  return (
                    <View
                      key={a.id}
                      style={[
                        styles.achCard,
                        {
                          borderColor: a.earned ? tier.color : theme.colors.outlineVariant,
                          backgroundColor: a.earned ? tier.color + '11' : theme.colors.surface,
                          opacity: a.earned ? 1 : 0.85,
                        },
                      ]}
                    >
                      <View style={[
                        styles.iconBox,
                        { backgroundColor: tier.color + '22' },
                      ]}>
                        <MaterialCommunityIcons name={a.icon} size={26} color={tier.color} />
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text variant="titleSmall" style={{ flex: 1 }} numberOfLines={1}>
                            {a.title}
                          </Text>
                          {a.earned ? (
                            <MaterialCommunityIcons
                              name="check-circle"
                              size={18}
                              color={tier.color}
                            />
                          ) : null}
                        </View>
                        <Text
                          variant="labelSmall"
                          style={{ color: theme.colors.onSurfaceVariant }}
                          numberOfLines={2}
                        >
                          {a.description}
                        </Text>
                        {!a.earned ? (
                          <>
                            <View style={styles.progressRow}>
                              <Text
                                variant="labelSmall"
                                style={{ color: theme.colors.onSurfaceVariant }}
                              >
                                {formatProgress(a.current, a.target)}
                              </Text>
                              <Text
                                variant="labelSmall"
                                style={{ color: tier.color, fontWeight: '600' }}
                              >
                                {Math.round((a.progress || 0) * 100)}%
                              </Text>
                            </View>
                            <ProgressBar
                              progress={a.progress || 0}
                              color={tier.color}
                              style={styles.progressBar}
                            />
                          </>
                        ) : (
                          <Text
                            variant="labelSmall"
                            style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}
                          >
                            {tier.label} · {formatDate(a.earned_at)}
                          </Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

function formatProgress(current, target) {
  if (target >= 1000000) return `${current} / ${target}`;
  if (target === 1 && current >= 1) return 'Готово';
  return `${current} / ${target}`;
}

function formatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: 24 },
  filterBar: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128,128,128,0.2)',
  },
  empty: { alignItems: 'center', padding: 32 },
  group: { paddingHorizontal: 16, marginTop: 16 },
  groupTitle: { marginBottom: 8, fontWeight: '700' },
  achCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  iconBox: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  progressBar: {
    marginTop: 4,
    borderRadius: 3,
    height: 5,
  },
});