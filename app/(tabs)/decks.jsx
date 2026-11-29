// app/(tabs)/decks.jsx
import { useState, useCallback, useMemo } from 'react';
import { View, FlatList, StyleSheet, Pressable } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Text, useTheme, ActivityIndicator, Card, Button, FAB,
  Portal, Modal, TextInput, Dialog, Snackbar, IconButton, Chip, Searchbar,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  getDecks, createDeck, updateDeck, deleteDeck, ALL_DECK_ID,
} from '../../src/decks';

function pluralCards(n) {
  if (n === 1) return 'карточка';
  if (n >= 2 && n <= 4) return 'карточки';
  return 'карточек';
}

function DeckRow({ deck, onPress, onMenu, theme }) {
  const total = deck.total || 0;
  const due = deck.due || 0;
  const fresh = deck.new || 0;
  const isVirtual = deck.id === ALL_DECK_ID;

  return (
    <Pressable
      onPress={() => onPress(deck)}
      style={({ pressed }) => [
        styles.deckRow,
        {
          borderColor: isVirtual ? theme.colors.primary : theme.colors.outlineVariant,
          backgroundColor: pressed ? theme.colors.surfaceVariant : theme.colors.surface,
        },
      ]}
    >
      {isVirtual ? (
        <MaterialCommunityIcons
          name="crown"
          size={28}
          color={theme.colors.tertiary}
          style={{ marginRight: 4 }}
        />
      ) : null}
      <View style={{ flex: 1 }}>
        <Text variant="titleMedium" numberOfLines={1}>{deck.name}</Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
          {total} {pluralCards(total)}
          {deck.description ? ` · ${deck.description}` : ''}
        </Text>
        <View style={styles.badgeRow}>
          <Chip compact style={[styles.badge, { backgroundColor: theme.colors.primaryContainer }]} textStyle={styles.badgeText}>
            <Text>{fresh} новых</Text>
          </Chip>
          <Chip compact style={[styles.badge, { backgroundColor: due > 0 ? theme.colors.tertiaryContainer : theme.colors.surfaceVariant }]} textStyle={styles.badgeText}>
            <Text>{due} к повторению</Text>
          </Chip>
        </View>
      </View>
      {isVirtual ? (
        <MaterialCommunityIcons name="chevron-right" size={24} color={theme.colors.onSurfaceVariant} />
      ) : (
        <IconButton icon="dots-vertical" size={20} onPress={() => onMenu(deck)} />
      )}
    </Pressable>
  );
}

export default function DecksScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [decks, setDecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [deckQuery, setDeckQuery] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDeck, setEditingDeck] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const [menuDeck, setMenuDeck] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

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

  const openCreate = () => {
    setEditingDeck(null);
    setDraftName('');
    setDraftDesc('');
    setDialogOpen(true);
  };

  const openEdit = (deck) => {
    if (deck.id === ALL_DECK_ID) return;
    setEditingDeck(deck);
    setDraftName(deck.name);
    setDraftDesc(deck.description || '');
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (saving) return;
    setDialogOpen(false);
    setEditingDeck(null);
  };

  const saveDeck = async () => {
    const name = draftName.trim();
    if (!name) {
      setSnack({ visible: true, message: 'Введите название' });
      return;
    }
    setSaving(true);
    try {
      if (editingDeck) {
        await updateDeck(editingDeck.id, { name, description: draftDesc });
      } else {
        await createDeck({ name, description: draftDesc });
      }
      setDialogOpen(false);
      setEditingDeck(null);
      await load();
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Не удалось сохранить') });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (deck) => {
    setMenuDeck(null);
    setDeleteTarget(deck);
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDeck(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Не удалось удалить') });
    }
  };

  const openDeck = (deck) => {
    router.push(`/deck/${encodeURIComponent(deck.id)}`);
  };

  const realDecks = decks.filter(d => d.id !== ALL_DECK_ID);
  const totalDue = realDecks.reduce((n, d) => n + (d.due || 0), 0);
  const totalNew = realDecks.reduce((n, d) => n + (d.new || 0), 0);

  const renderItem = useCallback(
    ({ item }) => (
      <DeckRow
        deck={item}
        theme={theme}
        onPress={openDeck}
        onMenu={(d) => setMenuDeck(d)}
      />
    ),
    [theme, openDeck]
  );

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <View style={styles.headerBlock}>
        <Text variant="headlineSmall">Колоды</Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
          {realDecks.length} {realDecks.length === 1 ? 'колода' : realDecks.length >= 2 && realDecks.length <= 4 ? 'колоды' : 'колод'}
          {realDecks.length > 0 ? ` · ${totalNew} новых · ${totalDue} к повторению` : ''}
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : decks.length === 0 ? (
        <View style={styles.empty}>
          <MaterialCommunityIcons
            name="cards-outline"
            size={64}
            color={theme.colors.onSurfaceVariant}
          />
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant, marginTop: 12, textAlign: 'center' }}
          >
            Пока нет колод. Создайте первую!
          </Text>
          <Button
            mode="contained"
            icon="plus"
            onPress={openCreate}
            style={{ marginTop: 16 }}
          >
            Создать колоду
          </Button>
        </View>
      ) : (
        <View style={styles.flex}>
          <Searchbar
            placeholder="Поиск колоды по названию"
            value={deckQuery}
            onChangeText={setDeckQuery}
            style={styles.search}
            inputStyle={styles.searchInput}
          />
          {visibleDecks.length === 0 ? (
            <View style={styles.empty}>
              <MaterialCommunityIcons
                name="magnify-close"
                size={56}
                color={theme.colors.onSurfaceVariant}
              />
              <Text
                variant="bodyMedium"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 12, textAlign: 'center' }}
              >
                Ничего не найдено по «{deckQuery.trim()}»
              </Text>
            </View>
          ) : (
            <FlatList
              data={visibleDecks}
              keyExtractor={(d) => d.id}
              renderItem={renderItem}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: insets.bottom + 96 },
              ]}
            />
          )}
        </View>
      )}

      {realDecks.length > 0 && (
        <FAB
          icon="plus"
          style={[styles.fab, { bottom: insets.bottom + 16 }]}
          onPress={openCreate}
        />
      )}

      <Portal>
        <Dialog visible={dialogOpen} onDismiss={closeDialog}>
          <Dialog.Title>{editingDeck ? 'Изменить колоду' : 'Новая колода'}</Dialog.Title>
          <Dialog.Content>
            <TextInput
              label="Название"
              value={draftName}
              onChangeText={setDraftName}
              mode="outlined"
              style={{ marginBottom: 8 }}
              disabled={saving}
            />
            <TextInput
              label="Описание (необязательно)"
              value={draftDesc}
              onChangeText={setDraftDesc}
              mode="outlined"
              multiline
              disabled={saving}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={closeDialog} disabled={saving}>Отмена</Button>
            <Button onPress={saveDeck} loading={saving} disabled={saving}>
              {editingDeck ? 'Сохранить' : 'Создать'}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Portal>
        <Modal
          visible={menuDeck !== null}
          onDismiss={() => setMenuDeck(null)}
          contentContainerStyle={{ paddingHorizontal: 16 }}
        >
          <Card style={{ paddingVertical: 8 }}>
            <Card.Content style={{ gap: 4 }}>
              <Text variant="titleMedium" numberOfLines={1}>{menuDeck?.name}</Text>
              <Button
                mode="text"
                icon="pencil"
                onPress={() => { const d = menuDeck; setMenuDeck(null); if (d) openEdit(d); }}
                contentStyle={styles.menuBtn}
                style={styles.menuBtn}
              >
                Переименовать
              </Button>
              <Button
                mode="text"
                icon="trash-can-outline"
                textColor={theme.colors.error}
                onPress={() => { const d = menuDeck; setMenuDeck(null); if (d) confirmDelete(d); }}
                contentStyle={styles.menuBtn}
                style={styles.menuBtn}
              >
                Удалить
              </Button>
              <Button
                mode="text"
                icon="cancel"
                onPress={() => setMenuDeck(null)}
                contentStyle={styles.menuBtn}
                style={styles.menuBtn}
              >
                Закрыть
              </Button>
            </Card.Content>
          </Card>
        </Modal>
      </Portal>

      <Portal>
        <Dialog visible={deleteTarget !== null} onDismiss={() => setDeleteTarget(null)}>
          <Dialog.Title>Удалить колоду?</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyMedium">
              «{deleteTarget?.name}» и все её карточки будут удалены. История повторений тоже.
              Это действие нельзя отменить.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleteTarget(null)}>Отмена</Button>
            <Button onPress={doDelete} textColor={theme.colors.error}>Удалить</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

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
  headerBlock: { padding: 16, paddingBottom: 8 },
  search: { marginHorizontal: 16, marginBottom: 8, borderRadius: 10 },
  searchInput: { fontSize: 14 },
  listContent: { paddingHorizontal: 16, paddingTop: 4 },
  deckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 8,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  badge: { height: 28 },
  badgeText: { fontSize: 12, marginVertical: 0 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  fab: { position: 'absolute', right: 16 },
  menuBtn: { justifyContent: 'flex-start' },
});