// app/deck/[id].jsx
import { useState, useCallback, useMemo, useDeferredValue, memo } from 'react';
import { View, FlatList, StyleSheet, Pressable, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import {
  Appbar, Text, useTheme, ActivityIndicator, Card, Button,
  IconButton, Snackbar, Divider, Portal, Dialog, Menu, FAB, Chip,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  getDeck, getDeckStats, getCardsInDeck, deleteCard,
  getNextDueDate, resetDeckProgress, ALL_DECK_ID,
} from '../../src/decks';
import { kanaToRomaji, kanaToCyrillic } from '../../src/utils/transliterate';
import { useVoicevox } from '../../src/voicevox/useVoicevox';

const STATE_LABEL = { 0: 'новая', 1: 'учится', 2: 'повторена', 3: 'переучивается' };

const SORT_OPTIONS = [
  { id: 'created_desc', label: 'Новые сначала' },
  { id: 'due_asc',      label: 'Due сначала' },
  { id: 'alpha_asc',    label: 'По алфавиту' },
  { id: 'reps_desc',    label: 'Больше повторений' },
];

const FILTER_OPTIONS = [
  { id: 'all',      label: 'Все' },
  { id: 'new',      label: 'Новые' },
  { id: 'due',      label: 'К повторению' },
  { id: 'learning', label: 'Учится' },
  { id: 'review',   label: 'В обороте' },
];

function fmtDue(ts) {
  if (!ts) return '—';
  const diff = ts - Date.now();
  if (diff <= 0) return 'сейчас';
  const min = Math.round(diff / 60000);
  if (min < 60) return `через ${min} мин`;
  const h = Math.round(min / 60);
  if (h < 24) return `через ${h} ч`;
  const d = Math.round(h / 24);
  if (d === 1) return 'завтра';
  if (d < 30) return `через ${d} дн`;
  const dt = new Date(ts);
  return dt.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

function applySortAndFilter(cards, sort, filter) {
  const now = Date.now();
  let arr = cards;

  if (filter === 'new') arr = arr.filter(c => c.state === 0);
  else if (filter === 'due') arr = arr.filter(c => c.state !== 0 && c.due && c.due <= now);
  else if (filter === 'learning') arr = arr.filter(c => c.state === 1 || c.state === 3);
  else if (filter === 'review') arr = arr.filter(c => c.state === 2);

  arr = [...arr];
  if (sort === 'created_desc') {
    arr.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  } else if (sort === 'due_asc') {
    arr.sort((a, b) => {
      const ad = a.due ?? Number.MAX_SAFE_INTEGER;
      const bd = b.due ?? Number.MAX_SAFE_INTEGER;
      return ad - bd;
    });
  } else if (sort === 'alpha_asc') {
    arr.sort((a, b) => String(a.front || '').localeCompare(String(b.front || ''), 'ja'));
  } else if (sort === 'reps_desc') {
    arr.sort((a, b) => (b.reps || 0) - (a.reps || 0));
  }
  return arr;
}

const CardRow = memo(function CardRow({
  item, isVirtual, theme, onEdit, onDelete, onSpeak, voicevoxDisabled,
}) {
  const [expanded, setExpanded] = useState(false);

  const transcriptions = useMemo(() => {
    const kana = String(item.front || '').trim();
    if (!kana) return null;
    const r = kanaToRomaji(kana);
    const c = kanaToCyrillic(kana);
    if (!r && !c) return null;
    return [r, c].filter(Boolean).join(' · ');
  }, [item.front]);

  const pitch = useMemo(() => {
    const p = item.pitch;
    if (!p) return null;
    return String(p).split('').join('-');
  }, [item.pitch]);

  const speakText = String(item.front || '').trim();

  return (
    <Pressable
      onPress={() => setExpanded(v => !v)}
      style={[styles.cardRow, { borderColor: theme.colors.outlineVariant }]}
    >
      <View style={{ flex: 1 }}>
        <View style={styles.cardTitleRow}>
          <Text variant="titleMedium" numberOfLines={1} style={{ flexShrink: 1 }}>
            {item.front}
          </Text>
          {item.katakana ? (
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.primary, marginLeft: 6 }}
              numberOfLines={1}
            >
              {item.katakana}
            </Text>
          ) : null}
          {item.kanji ? (
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant, marginLeft: 6 }}
              numberOfLines={1}
            >
              {item.kanji}
            </Text>
          ) : null}
          {speakText ? (
            <IconButton
              icon="volume-medium"
              size={18}
              disabled={voicevoxDisabled}
              onPress={(e) => { e.stopPropagation?.(); onSpeak(speakText); }}
              style={{ margin: 0, marginLeft: 4 }}
              accessibilityLabel="Озвучить"
            />
          ) : null}
        </View>

        {transcriptions ? (
          <Text
            variant="bodySmall"
            numberOfLines={1}
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {transcriptions}
          </Text>
        ) : null}

        <Text
          variant="bodyMedium"
          numberOfLines={expanded ? undefined : 2}
          style={{ marginTop: 2 }}
        >
          {item.back}
        </Text>

        {pitch ? (
          <Text
            variant="labelSmall"
            style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}
          >
            Тон: {pitch}
          </Text>
        ) : null}

        {expanded && item.notes ? (
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant, marginTop: 4, fontStyle: 'italic' }}
          >
            {item.notes}
          </Text>
        ) : null}

        <View style={styles.metaRow}>
          <Text variant="labelSmall" style={{ color: theme.colors.outline }}>
            {STATE_LABEL[item.state] || '—'}
          </Text>
          <Text variant="labelSmall" style={{ color: theme.colors.outline }}>
            след. {fmtDue(item.due)}
          </Text>
          {item.reps > 0 && (
            <Text variant="labelSmall" style={{ color: theme.colors.outline }}>
              reps {item.reps}
            </Text>
          )}
        </View>
      </View>

      {!isVirtual ? (
        <View style={styles.actionsCol}>
          <IconButton
            icon="pencil"
            size={20}
            onPress={(e) => { e.stopPropagation?.(); onEdit(item); }}
            style={{ margin: 0 }}
            accessibilityLabel="Редактировать"
          />
          <IconButton
            icon="trash-can-outline"
            size={20}
            iconColor={theme.colors.error}
            onPress={(e) => { e.stopPropagation?.(); onDelete(item); }}
            style={{ margin: 0 }}
            accessibilityLabel="Удалить"
          />
        </View>
      ) : null}
    </Pressable>
  );
});

export default function DeckDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const deckId = String(id);
  const isVirtual = deckId === ALL_DECK_ID;
  const voicevox = useVoicevox();

  const [deck, setDeck] = useState(null);
  const [stats, setStats] = useState(null);
  const [cards, setCards] = useState([]);
  const [nextDue, setNextDue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const [sort, setSort] = useState('created_desc');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, s, list, nd] = await Promise.all([
        getDeck(deckId),
        getDeckStats(deckId),
        getCardsInDeck(deckId, 10000),
        getNextDueDate(deckId),
      ]);
      setDeck(d);
      setStats(s);
      setCards(list);
      setNextDue(nd);
    } catch {
      setSnack({ visible: true, message: 'Не удалось загрузить колоду' });
    } finally {
      setLoading(false);
    }
  }, [deckId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const sortedCards = useMemo(
    () => applySortAndFilter(cards, sort, filter),
    [cards, sort, filter]
  );

  const visibleCards = useDeferredValue(sortedCards);

  // Возврат к колоде, а не в список колод
  const goBack = useCallback(() => {
    if (router.canGoBack?.()) router.back();
    else router.replace('/decks');
  }, [router]);

  const startReview   = () => router.push(`/review-session?deck=${encodeURIComponent(deckId)}&from=deck`);
  const startPractice = () => router.push(`/review-session?deck=${encodeURIComponent(deckId)}&mode=practice&from=deck`);
  const startWriting  = () => router.push(`/review-session?deck=${encodeURIComponent(deckId)}&mode=writing&from=deck`);
  const startQuiz     = () => router.push(`/deck-quiz?deck=${encodeURIComponent(deckId)}&from=deck`);
  const startWritingPractice = () => router.push(`/review-session?deck=${encodeURIComponent(deckId)}&mode=writing&practice=1&from=deck`);

  const openNewCard = () => {
    if (isVirtual) return;
    router.push(`/deck-card/edit?deckId=${encodeURIComponent(deckId)}`);
  };

  const openEditCard = useCallback((card) => {
    if (isVirtual) return;
    router.push(`/deck-card/edit?id=${encodeURIComponent(card.id)}`);
  }, [isVirtual, router]);

  const handleDeletePress = useCallback((card) => {
    setDeleteTarget(card);
  }, []);

  const speak = useCallback(async (text) => {
    if (!voicevox.isReady) {
      setSnack({ visible: true, message: 'Голос ещё загружается' });
      return;
    }
    try { await voicevox.speak(text); }
    catch { setSnack({ visible: true, message: 'Не удалось озвучить' }); }
  }, [voicevox.isReady, voicevox.speak]);

  const voicevoxDisabled = useMemo(
    () => !voicevox.isReady || voicevox.synthesizing,
    [voicevox.isReady, voicevox.synthesizing]
  );

  const doDeleteCard = async () => {
    if (!deleteTarget) return;
    try {
      await deleteCard(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch {
      setSnack({ visible: true, message: 'Не удалось удалить карточку' });
    }
  };

  const doReset = async () => {
    try {
      await resetDeckProgress(deckId);
      setResetOpen(false);
      await load();
      setSnack({ visible: true, message: 'Прогресс сброшен' });
    } catch {
      setSnack({ visible: true, message: 'Не удалось сбросить' });
    }
  };

  const renderCard = useCallback(
    ({ item }) => (
      <CardRow
        item={item}
        isVirtual={isVirtual}
        theme={theme}
        onEdit={openEditCard}
        onDelete={handleDeletePress}
        onSpeak={speak}
        voicevoxDisabled={voicevoxDisabled}
      />
    ),
    [isVirtual, theme, openEditCard, handleDeletePress, speak, voicevoxDisabled]
  );

  const keyExtractor = useCallback((c) => c.id, []);

  if (loading || !deck) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <Appbar.Header>
          <Appbar.BackAction onPress={goBack} />
          <Appbar.Content title="Колода" />
        </Appbar.Header>
        <ActivityIndicator style={{ marginTop: 32 }} />
      </View>
    );
  }

  const due = stats?.due || 0;
  const fresh = stats?.new || 0;
  const total = stats?.total || 0;
  const activeCount = due + fresh;
  const hasDue = activeCount > 0;
  const canQuiz = total >= 2;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={goBack} />
        <Appbar.Content
          title={deck.name}
          titleStyle={isVirtual ? { color: theme.colors.tertiary } : undefined}
        />
        {!isVirtual ? (
          <Menu
            visible={menuOpen}
            onDismiss={() => setMenuOpen(false)}
            anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenuOpen(true)} />}
          >
            <Menu.Item
              onPress={() => { setMenuOpen(false); setResetOpen(true); }}
              title="Сбросить прогресс"
              leadingIcon="restore"
            />
          </Menu>
        ) : null}
      </Appbar.Header>

      <View style={styles.topBlock}>
        {deck.description ? (
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}
          >
            {deck.description}
          </Text>
        ) : null}

        <Card style={{ marginBottom: 12 }}>
          <Card.Content>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text variant="headlineSmall" style={{ color: theme.colors.primary }}>{fresh}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>новых</Text>
              </View>
              <View style={styles.statBox}>
                <Text
                  variant="headlineSmall"
                  style={{ color: due > 0 ? theme.colors.tertiary : theme.colors.onSurface }}
                >
                  {due}
                </Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>к повторению</Text>
              </View>
              <View style={styles.statBox}>
                <Text variant="headlineSmall">{total}</Text>
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>всего</Text>
              </View>
            </View>
            <Divider style={{ marginVertical: 8 }} />
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              Учится: {stats?.learning || 0} · На повторении: {stats?.review || 0}
            </Text>
            {!hasDue && total > 0 && nextDue ? (
              <Text
                variant="bodySmall"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}
              >
                Следующая карточка {fmtDue(nextDue)}
              </Text>
            ) : null}
          </Card.Content>
        </Card>

        {hasDue ? (
          <Button
            mode="contained-tonal" icon="play" onPress={startReview}
            style={{ marginBottom: 8 }}
          >
            Повторить ({activeCount})
          </Button>
        ) : total > 0 ? (
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center', marginBottom: 8 }}
          >
            Все карточки на сегодня пройдены. SRS даёт им «отдохнуть».
          </Text>
        ) : null}

        {total > 0 ? (
          <Button
            mode="outlined" icon="gesture" onPress={startPractice}
            style={{ marginBottom: 8 }}
          >
            Тренировать сейчас (без SRS)
          </Button>
        ) : null}

        {total > 0 ? (
          <Button mode="outlined" icon="pencil" onPress={startWriting} style={{ marginBottom: 8 }}>
            Написание (SRS)
          </Button>
        ) : null}
        {total > 0 ? (
          <Button mode="outlined" icon="draw" onPress={startWritingPractice} style={{ marginBottom: 8 }}>
            Написание (без SRS)
          </Button>
        ) : null}

        {canQuiz ? (
          <Button
            mode="outlined" icon="clipboard-check-outline" onPress={startQuiz}
            style={{ marginBottom: 12 }}
          >
            Тест (варианты)
          </Button>
        ) : null}

        <View style={styles.chipsWrap}>
          <View style={styles.chipsIconBox}>
            <MaterialCommunityIcons name="sort" size={16} color={theme.colors.onSurfaceVariant} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {SORT_OPTIONS.map(o => (
              <Chip
                key={o.id}
                selected={sort === o.id}
                onPress={() => setSort(o.id)}
                showSelectedCheck={false}
                compact
              >
                {o.label}
              </Chip>
            ))}
          </ScrollView>
        </View>

        <View style={styles.chipsWrap}>
          <View style={styles.chipsIconBox}>
            <MaterialCommunityIcons name="filter-variant" size={16} color={theme.colors.onSurfaceVariant} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {FILTER_OPTIONS.map(o => (
              <Chip
                key={o.id}
                selected={filter === o.id}
                onPress={() => setFilter(o.id)}
                showSelectedCheck={false}
                compact
              >
                {o.label}
              </Chip>
            ))}
          </ScrollView>
        </View>

        <Text variant="titleSmall" style={{ marginTop: 8, marginBottom: 4 }}>
          Карточки ({visibleCards.length}{cards.length !== visibleCards.length ? ` из ${cards.length}` : ''})
        </Text>
      </View>

      <FlatList
        data={visibleCards}
        keyExtractor={keyExtractor}
        renderItem={renderCard}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + (isVirtual ? 24 : 96) }]}
        removeClippedSubviews
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={50}
        windowSize={5}
        ListEmptyComponent={
          <View style={{ padding: 24, alignItems: 'center' }}>
            <MaterialCommunityIcons
              name={filter !== 'all' ? 'filter-remove-outline' : 'inbox-outline'}
              size={48}
              color={theme.colors.onSurfaceVariant}
            />
            <Text
              variant="bodyMedium"
              style={{ color: theme.colors.onSurfaceVariant, marginTop: 8, textAlign: 'center' }}
            >
              {filter !== 'all'
                ? 'Нет карточек, подходящих под фильтр'
                : isVirtual
                ? 'Пока нет карточек ни в одной колоде.'
                : 'В колоде пока нет карточек.'}
            </Text>
            {filter !== 'all' ? (
              <Button mode="text" onPress={() => setFilter('all')} style={{ marginTop: 8 }}>
                Сбросить фильтр
              </Button>
            ) : !isVirtual ? (
              <>
                <Button
                  mode="outlined" icon="plus" onPress={openNewCard}
                  style={{ marginTop: 12 }}
                >
                  Создать карточку
                </Button>
                <Button
                  mode="outlined" icon="book-search" onPress={() => router.push('/dictionary')}
                  style={{ marginTop: 8 }}
                >
                  Открыть словарь
                </Button>
              </>
            ) : null}
          </View>
        }
      />

      {!isVirtual ? (
        <FAB
          icon="plus"
          label="Карточка"
          style={[styles.fab, { bottom: insets.bottom + 16 }]}
          onPress={openNewCard}
        />
      ) : null}

      <Snackbar
        visible={snack.visible}
        onDismiss={() => setSnack({ visible: false, message: '' })}
        duration={2500}
      >
        {snack.message}
      </Snackbar>

      {!isVirtual ? (
        <>
          <Portal>
            <Dialog visible={deleteTarget !== null} onDismiss={() => setDeleteTarget(null)}>
              <Dialog.Title>Удалить карточку?</Dialog.Title>
              <Dialog.Content>
                <Text variant="bodyMedium" numberOfLines={3}>
                  {deleteTarget?.front}
                  {deleteTarget?.katakana ? ` / ${deleteTarget.katakana}` : ''}
                  {deleteTarget?.kanji ? ` (${deleteTarget.kanji})` : ''}
                  {' — '}
                  {deleteTarget?.back}
                </Text>
              </Dialog.Content>
              <Dialog.Actions>
                <Button onPress={() => setDeleteTarget(null)}>Отмена</Button>
                <Button onPress={doDeleteCard} textColor={theme.colors.error}>Удалить</Button>
              </Dialog.Actions>
            </Dialog>
          </Portal>

          <Portal>
            <Dialog visible={resetOpen} onDismiss={() => setResetOpen(false)}>
              <Dialog.Title>Сбросить прогресс?</Dialog.Title>
              <Dialog.Content>
                <Text variant="bodyMedium">
                  Все {total} карточек вернутся в состояние «новая». История повторений сохранится,
                  но SRS-состояние (due, stability, difficulty) сбросится.
                </Text>
              </Dialog.Content>
              <Dialog.Actions>
                <Button onPress={() => setResetOpen(false)}>Отмена</Button>
                <Button onPress={doReset} textColor={theme.colors.error}>Сбросить</Button>
              </Dialog.Actions>
            </Dialog>
          </Portal>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBlock: { paddingHorizontal: 16, paddingTop: 8 },
  listContent: { paddingHorizontal: 16, paddingTop: 4 },

  statsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  statBox: { alignItems: 'center', flex: 1 },

  cardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
    gap: 8,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginLeft: -4,
  },
  metaRow: {
    flexDirection: 'row',
    marginTop: 4,
    gap: 8,
    flexWrap: 'wrap',
  },
  actionsCol: {
    flexDirection: 'column',
    alignItems: 'center',
    marginLeft: 2,
  },

  chipsWrap: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  chipsIconBox: { width: 24, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  chipsRow: { alignItems: 'center', gap: 6, paddingVertical: 2 },

  fab: { position: 'absolute', right: 16 },
});