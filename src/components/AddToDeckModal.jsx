// src/components/AddToDeckModal.jsx
import { useState, useEffect, useCallback, useMemo } from 'react';
import { View, StyleSheet, Pressable, ScrollView } from 'react-native';
import {
  Portal, Modal, Text, Button, TextInput, Divider, ActivityIndicator,
  useTheme, Snackbar, ProgressBar, Searchbar,
} from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  getDecks, createDeck, addCardFromEntry, addCardsFromEntries,
  getDecksForEntry, ALL_DECK_ID,
} from '../decks';

export default function AddToDeckModal({
  visible, entries, source, label, onClose, onAdded,
}) {
  const theme = useTheme();
  const [decks, setDecks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [progress, setProgress] = useState(null);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [alreadyIn, setAlreadyIn] = useState(new Set());
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [deckQuery, setDeckQuery] = useState('');

  const isBulk = Array.isArray(entries) && entries.length > 1;
  const single = Array.isArray(entries) && entries.length === 1 ? entries[0] : null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getDecks();
      // Царь-колода наполняется автоматически — в выбор не попадает
      setDecks((Array.isArray(list) ? list : []).filter(d => d.id !== ALL_DECK_ID));
      if (single && source) {
        const s = await getDecksForEntry(source, single.id);
        setAlreadyIn(s);
      } else {
        setAlreadyIn(new Set());
      }
    } catch {
      setSnack({ visible: true, message: 'Не удалось загрузить колоды' });
    } finally {
      setLoading(false);
    }
  }, [single, source]);

  useEffect(() => {
    if (visible) {
      setNewName('');
      setDeckQuery('');
      setProgress(null);
      load();
    }
  }, [visible, load]);

  // Фильтр колод по названию (без учёта регистра), Царь-колода исключена
  const visibleDecks = useMemo(() => {
    const base = decks.filter(d => d.id !== ALL_DECK_ID);
    const q = deckQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(d => (d.name || '').toLowerCase().includes(q));
  }, [decks, deckQuery]);

  const close = () => {
    if (adding || creating) return;
    onClose();
  };

  const handleAdd = async (deck) => {
    if (!entries || entries.length === 0) return;
    if (deck.id === ALL_DECK_ID) return;
    setAdding(true);
    setProgress(isBulk ? { done: 0, total: entries.length } : null);
    try {
      if (entries.length === 1) {
        await addCardFromEntry(deck.id, entries[0], source);
        onAdded?.(deck, 1, 0);
      } else {
        const result = await addCardsFromEntries(
          deck.id,
          entries,
          source,
          (done, total) => setProgress({ done, total })
        );
        onAdded?.(deck, result.added, result.skipped);
      }
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Не удалось добавить') });
    } finally {
      setAdding(false);
      setProgress(null);
    }
  };

  const createAndAdd = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const id = await createDeck({ name });
      const deck = { id, name, total: 0 };
      setDecks(prev => [deck, ...prev]);
      setNewName('');
      await handleAdd(deck);
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Не удалось создать') });
    } finally {
      setCreating(false);
    }
  };

  const disabled = adding || creating;
  const progressPct = progress && progress.total > 0
    ? progress.done / progress.total
    : 0;

  return (
    <Portal>
      <Modal
        visible={visible}
        onDismiss={close}
        contentContainerStyle={styles.container}
      >
        <View style={[styles.content, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.header}>
            <Text variant="titleMedium">В колоду</Text>
            {isBulk ? (
              <View style={[styles.bulkBadge, { backgroundColor: theme.colors.primaryContainer }]}>
                <Text variant="labelSmall" style={{ color: theme.colors.onPrimaryContainer }}>
                  {entries.length} карточек
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant, marginTop: 4, marginBottom: 12 }}
            numberOfLines={3}
          >
            {label}
          </Text>

          {progress ? (
            <View style={styles.progressBlock}>
              <Text variant="bodySmall" style={{ fontWeight: '600' }}>
                Добавляю… {progress.done} / {progress.total}
              </Text>
              <ProgressBar
                progress={progressPct}
                style={{ marginTop: 6, height: 6, borderRadius: 3 }}
              />
            </View>
          ) : loading ? (
            <ActivityIndicator style={{ marginVertical: 16 }} />
          ) : decks.length === 0 ? (
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center', marginVertical: 12 }}
            >
              Нет колод. Создайте первую ниже.
            </Text>
          ) : (
            <>
              <Searchbar
                placeholder="Поиск колоды по названию"
                value={deckQuery}
                onChangeText={setDeckQuery}
                style={styles.search}
                inputStyle={styles.searchInput}
                disabled={disabled}
              />
              {visibleDecks.length === 0 ? (
                <Text
                  variant="bodySmall"
                  style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center', marginVertical: 12 }}
                >
                  Ничего не найдено по «{deckQuery.trim()}»
                </Text>
              ) : (
                <ScrollView
                  style={{ maxHeight: 320 }}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {visibleDecks.map(d => {
                    const already = single && alreadyIn.has(d.id);
                    return (
                      <Pressable
                        key={d.id}
                        disabled={disabled}
                        onPress={() => handleAdd(d)}
                        style={({ pressed }) => [
                          styles.deckOption,
                          {
                            borderColor: theme.colors.outlineVariant,
                            backgroundColor: pressed ? theme.colors.surfaceVariant : theme.colors.surface,
                            opacity: disabled ? 0.6 : 1,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text variant="bodyLarge">{d.name}</Text>
                          <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                            {d.total || 0} карточек
                          </Text>
                        </View>
                        {already ? (
                          <View style={[styles.alreadyBadge, { borderColor: theme.colors.outlineVariant }]}>
                            <MaterialCommunityIcons name="check" size={14} color={theme.colors.primary} />
                            <Text variant="labelSmall" style={{ color: theme.colors.primary, marginLeft: 4 }}>
                              в колоде
                            </Text>
                          </View>
                        ) : (
                          <MaterialCommunityIcons
                            name="plus-circle-outline"
                            size={24}
                            color={theme.colors.primary}
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </>
          )}

          <Divider style={{ marginVertical: 12 }} />

          <View style={styles.newDeckRow}>
            <TextInput
              label="Новая колода"
              value={newName}
              onChangeText={setNewName}
              mode="outlined"
              dense
              style={{ flex: 1 }}
              disabled={disabled}
            />
            <Button
              mode="contained"
              icon="plus"
              onPress={createAndAdd}
              disabled={!newName.trim() || disabled}
              loading={creating}
              style={{ marginLeft: 8 }}
              compact
            >
              Создать
            </Button>
          </View>

          <Button mode="text" onPress={close} style={{ marginTop: 8 }} disabled={disabled}>
            Закрыть
          </Button>
        </View>
      </Modal>

      <Snackbar
        visible={snack.visible}
        onDismiss={() => setSnack({ visible: false, message: '' })}
        duration={2500}
      >
        {snack.message}
      </Snackbar>
    </Portal>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingVertical: 24, justifyContent: 'center' },
  content: { padding: 16, borderRadius: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bulkBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  progressBlock: { paddingVertical: 16 },
  search: { marginBottom: 8, borderRadius: 10 },
  searchInput: { fontSize: 14 },
  deckOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
    gap: 8,
  },
  newDeckRow: { flexDirection: 'row', alignItems: 'center' },
  alreadyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 24,
  },
});