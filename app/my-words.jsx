// app/my-words.jsx
import { useState, useCallback } from 'react';
import { View, FlatList, StyleSheet, Pressable } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Appbar, Text, useTheme, ActivityIndicator, Chip, Button, Snackbar, FAB,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getUserWords, getUserWordCount } from '../src/userDict';
import { kanaToRomaji, kanaToCyrillic } from '../src/utils/transliterate';
import { useVoicevox } from '../src/voicevox/useVoicevox';
import { recordEvent } from '../src/stats';
import AddToDeckModal from '../src/components/AddToDeckModal';

export default function MyWordsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const voicevox = useVoicevox();

  const [words, setWords] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [snack, setSnack] = useState({ visible: false, message: '' });
  const [addPayload, setAddPayload] = useState(null);

  const voicevoxDisabled = !voicevox.isReady || voicevox.synthesizing;

  const speak = useCallback((text) => {
    if (!text) return;
    if (!voicevox.isReady) {
      setSnack({ visible: true, message: 'Голос ещё загружается' });
      return;
    }
    voicevox.speak(text);
    recordEvent('speak', { text, mode: 'voicevox', context: 'my-words' });
  }, [voicevox.isReady, voicevox.speak]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, c] = await Promise.all([getUserWords(500), getUserWordCount()]);
      setWords(list);
      setCount(c);
    } catch {
      setSnack({ visible: true, message: 'Не удалось загрузить' });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openAddToDeck = useCallback((item) => {
    const title = (item.kanji?.[0] || item.kana?.[0] || '') + ' — ' + (item.gloss_ru || '');
    setAddPayload({ entries: [item], source: 'user', label: title });
  }, []);

  const onAdded = useCallback((deck, added, skipped) => {
    setAddPayload(null);
    let msg = `Добавлено в «${deck.name}»: ${added}`;
    if (skipped > 0) msg += ` (пропущено: ${skipped})`;
    setSnack({ visible: true, message: msg });
  }, []);

  const renderItem = useCallback(
    ({ item }) => {
      const kanaList = Array.isArray(item.kana) ? item.kana : [item.kana].filter(Boolean);
      const kanji = item.kanji?.[0] || '';
      return (
        <Pressable
          onPress={() => router.push(`/word/edit?id=${encodeURIComponent(item.id)}`)}
          style={({ pressed }) => [
            styles.entry,
            {
              borderColor: theme.colors.outlineVariant,
              backgroundColor: pressed
                ? theme.colors.surfaceVariant
                : theme.colors.surface,
            },
          ]}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.chipsRow}>
              {kanji ? (
                <Chip compact style={styles.chip} textStyle={styles.chipText}>
                  {kanji}
                </Chip>
              ) : null}
              {kanaList.map((kana, idx) => {
                const romaji = kanaToRomaji(kana);
                const cyr = kanaToCyrillic(kana);
                return (
                  <View key={idx} style={styles.kanaBlock}>
                    <Chip
                      compact
                      icon="volume-medium"
                      onPress={() => speak(kana)}
                      disabled={voicevoxDisabled}
                      style={styles.chip}
                      textStyle={[styles.chipText, { color: theme.colors.primary }]}
                    >
                      {kana}
                    </Chip>
                    {romaji || cyr ? (
                      <Text
                        variant="bodySmall"
                        style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}
                      >
                        {romaji}{romaji && cyr ? ' · ' : ''}{cyr}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
            <Text variant="bodyMedium" style={{ marginTop: 6 }} numberOfLines={2}>
              {item.gloss_ru}
            </Text>
            {item.notes ? (
              <Text
                variant="bodySmall"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}
                numberOfLines={2}
              >
                {item.notes}
              </Text>
            ) : null}

            <Button
              compact
              mode="outlined"
              icon="playlist-plus"
              onPress={() => openAddToDeck(item)}
              style={styles.deckBtn}
              contentStyle={styles.deckBtnContent}
              labelStyle={styles.deckBtnLabel}
            >
              В колоду
            </Button>
          </View>
          <MaterialCommunityIcons
            name="pencil"
            size={20}
            color={theme.colors.onSurfaceVariant}
          />
        </Pressable>
      );
    },
    [router, theme, speak, voicevoxDisabled, openAddToDeck]
  );

  const plural = count === 1 ? 'слово' : count >= 2 && count <= 4 ? 'слова' : 'слов';

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title="Мои слова" subtitle={`${count} ${plural}`} />
        <Appbar.Action icon="plus" onPress={() => router.push('/word/edit')} />
      </Appbar.Header>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : words.length === 0 ? (
        <View style={styles.empty}>
          <MaterialCommunityIcons
            name="notebook-plus-outline"
            size={64}
            color={theme.colors.onSurfaceVariant}
          />
          <Text
            variant="bodyMedium"
            style={{
              color: theme.colors.onSurfaceVariant,
              marginTop: 12,
              textAlign: 'center',
            }}
          >
            Здесь будут ваши слова. Добавьте первое!
          </Text>
          <Button
            mode="contained"
            icon="plus"
            onPress={() => router.push('/word/edit')}
            style={{ marginTop: 16 }}
          >
            Добавить слово
          </Button>
        </View>
      ) : (
        <FlatList
          data={words}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 96 },
          ]}
        />
      )}

      {words.length > 0 && (
        <FAB
          icon="plus"
          style={[styles.fab, { bottom: insets.bottom + 16 }]}
          onPress={() => router.push('/word/edit')}
        />
      )}

      <Snackbar
        visible={snack.visible}
        onDismiss={() => setSnack({ visible: false, message: '' })}
        duration={2500}
      >
        {snack.message}
      </Snackbar>

      <AddToDeckModal
        visible={addPayload !== null}
        entries={addPayload?.entries || []}
        source={addPayload?.source || 'user'}
        label={addPayload?.label || ''}
        onClose={() => setAddPayload(null)}
        onAdded={onAdded}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  listContent: { padding: 12 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
    gap: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  kanaBlock: { alignItems: 'flex-start' },
  chip: {
    marginRight: 0,
    height: 30,
  },
  chipText: { fontSize: 14, marginVertical: 0 },
  deckBtn: { marginTop: 8, alignSelf: 'flex-start', borderRadius: 8 },
  deckBtnContent: { paddingHorizontal: 8 },
  deckBtnLabel: { fontSize: 12 },
  fab: {
    position: 'absolute',
    right: 16,
  },
});