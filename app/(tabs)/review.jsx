// app/(tabs)/review.jsx
import { useState, useCallback, useMemo } from 'react';
import { View, StyleSheet, Pressable, FlatList } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Text, useTheme, ActivityIndicator, Chip, Portal, Modal, Button, Divider, Searchbar,
} from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getDecks, ALL_DECK_ID } from '../../src/decks';

export default function ReviewTabScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [decks, setDecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState(null);
  const [deckQuery, setDeckQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { setDecks(await getDecks()); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Фильтр колод по названию (без учёта регистра)
  const visibleDecks = useMemo(() => {
    const q = deckQuery.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(d => (d.name || '').toLowerCase().includes(q));
  }, [decks, deckQuery]);

  const go = (item, mode) => {
    setPicked(null);
    const base = `/review-session?deck=${encodeURIComponent(item.id)}&from=tab`;
    if (mode === 'cards-srs') router.push(base);
    else if (mode === 'cards-practice') router.push(`${base}&mode=practice`);
    else if (mode === 'writing-srs') router.push(`${base}&mode=writing`);
    else if (mode === 'writing-practice') router.push(`${base}&mode=writing&practice=1`);
  };

  if (loading) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  const pickedDue = picked?.due || 0;
  const pickedNew = picked?.new || 0;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Searchbar
        placeholder="Поиск колоды по названию"
        value={deckQuery}
        onChangeText={setDeckQuery}
        style={styles.search}
        inputStyle={styles.searchInput}
      />

      <FlatList
        data={visibleDecks}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 96 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialCommunityIcons
              name={deckQuery.trim() ? 'magnify-close' : 'cards-outline'}
              size={56}
              color={theme.colors.onSurfaceVariant}
            />
            <Text
              variant="bodyMedium"
              style={{ color: theme.colors.onSurfaceVariant, marginTop: 12, textAlign: 'center' }}
            >
              {deckQuery.trim()
                ? `Ничего не найдено по «${deckQuery.trim()}»`
                : 'Пока нет колод для повторения.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const due = item.due || 0;
          const fresh = item.new || 0;
          const total = item.total || 0;
          const canReview = due + fresh > 0;
          const canPractice = total > 0;
          const disabled = !canPractice;
          const isVirtual = item.id === ALL_DECK_ID;
          return (
            <Pressable onPress={() => setPicked(item)} disabled={disabled}
              style={({ pressed }) => [styles.deckRow, {
                borderColor: isVirtual ? theme.colors.primary : theme.colors.outlineVariant,
                backgroundColor: pressed ? theme.colors.surfaceVariant : theme.colors.surface,
                opacity: disabled ? 0.5 : 1,
              }]}>
              {isVirtual ? (
                <MaterialCommunityIcons name="crown" size={28} color={theme.colors.tertiary}
                  style={{ marginRight: 4 }} />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text variant="titleMedium" numberOfLines={1}>{item.name}</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <Chip compact
                    style={[styles.badge, { backgroundColor: theme.colors.primaryContainer }]}
                    textStyle={styles.badgeText}>{fresh} новых</Chip>
                  <Chip compact
                    style={[styles.badge, { backgroundColor: due > 0 ? theme.colors.tertiaryContainer : theme.colors.surfaceVariant }]}
                    textStyle={styles.badgeText}>{due} к повторению</Chip>
                </View>
              </View>
              <MaterialCommunityIcons name={canReview ? 'play-circle' : 'gesture'}
                size={28} color={theme.colors.primary} />
            </Pressable>
          );
        }}
      />

      <Portal>
        <Modal visible={!!picked} onDismiss={() => setPicked(null)}
          contentContainerStyle={styles.modalContainer}>
          <View style={[styles.modalContent, { backgroundColor: theme.colors.surface }]}>
            <View style={styles.modalHeader}>
              <MaterialCommunityIcons name="cards" size={28} color={theme.colors.primary} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text variant="titleMedium" numberOfLines={1}>{picked?.name || ''}</Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {pickedDue + pickedNew} к работе · {picked?.total || 0} всего
                </Text>
              </View>
            </View>

            <Divider style={{ marginVertical: 12 }} />

            <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 6 }}>
              Карточки
            </Text>

            <Pressable onPress={() => go(picked, 'cards-srs')}
              disabled={pickedDue + pickedNew === 0}
              style={({ pressed }) => [styles.choiceRow, {
                backgroundColor: pressed ? theme.colors.surfaceVariant : 'transparent',
                opacity: (pickedDue + pickedNew === 0) ? 0.4 : 1,
              }]}>
              <MaterialCommunityIcons name="play-circle" size={24} color={theme.colors.primary} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text variant="bodyLarge">С SRS</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  С учётом интервалов повторения
                </Text>
              </View>
            </Pressable>

            <Pressable onPress={() => go(picked, 'cards-practice')}
              disabled={(picked?.total || 0) === 0}
              style={({ pressed }) => [styles.choiceRow, {
                backgroundColor: pressed ? theme.colors.surfaceVariant : 'transparent',
                opacity: ((picked?.total || 0) === 0) ? 0.4 : 1,
              }]}>
              <MaterialCommunityIcons name="gesture" size={24} color={theme.colors.tertiary} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text variant="bodyLarge">Без SRS</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Тренировка, прогресс не сохраняется
                </Text>
              </View>
            </Pressable>

            <Divider style={{ marginVertical: 12 }} />

            <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 6 }}>
              Прописи
            </Text>

            <Pressable onPress={() => go(picked, 'writing-srs')}
              disabled={pickedDue + pickedNew === 0}
              style={({ pressed }) => [styles.choiceRow, {
                backgroundColor: pressed ? theme.colors.surfaceVariant : 'transparent',
                opacity: (pickedDue + pickedNew === 0) ? 0.4 : 1,
              }]}>
              <MaterialCommunityIcons name="pencil" size={24} color={theme.colors.primary} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text variant="bodyLarge">С SRS</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Письмо с интервалами
                </Text>
              </View>
            </Pressable>

            <Pressable onPress={() => go(picked, 'writing-practice')}
              disabled={(picked?.total || 0) === 0}
              style={({ pressed }) => [styles.choiceRow, {
                backgroundColor: pressed ? theme.colors.surfaceVariant : 'transparent',
                opacity: ((picked?.total || 0) === 0) ? 0.4 : 1,
              }]}>
              <MaterialCommunityIcons name="draw" size={24} color={theme.colors.tertiary} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text variant="bodyLarge">Без SRS</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Тренировка письма, прогресс не сохраняется
                </Text>
              </View>
            </Pressable>

            <Button mode="text" onPress={() => setPicked(null)} style={{ marginTop: 8 }}>
              Отмена
            </Button>
          </View>
        </Modal>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { margin: 16, marginBottom: 4, borderRadius: 10 },
  searchInput: { fontSize: 14 },
  empty: { alignItems: 'center', justifyContent: 'center', padding: 24, marginTop: 24 },
  deckRow: {
    flexDirection: 'row', alignItems: 'center', padding: 12,
    borderRadius: 12, borderWidth: 1, marginBottom: 8, gap: 8,
  },
  badge: { height: 28 },
  badgeText: { fontSize: 12, marginVertical: 0 },

  modalContainer: { paddingHorizontal: 16, justifyContent: 'center' },
  modalContent: { padding: 16, borderRadius: 16 },
  modalHeader: { flexDirection: 'row', alignItems: 'center' },
  choiceRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10,
    marginBottom: 4,
  },
});