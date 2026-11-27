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

export default function MyWordsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [words, setWords] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [snack, setSnack] = useState({ visible: false, message: '' });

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

  const renderItem = useCallback(
    ({ item }) => {
      const kana = item.kana?.[0] || '';
      const kanji = item.kanji?.[0] || '';
      const romaji = kanaToRomaji(kana);
      const cyr = kanaToCyrillic(kana);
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
              <Chip compact style={styles.chip} textStyle={styles.chipText}>
                {kana}
              </Chip>
            </View>
            {romaji || cyr ? (
              <Text
                variant="bodySmall"
                style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}
              >
                {romaji} · {cyr}
              </Text>
            ) : null}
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
          </View>
          <MaterialCommunityIcons
            name="pencil"
            size={20}
            color={theme.colors.onSurfaceVariant}
          />
        </Pressable>
      );
    },
    [router, theme]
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
  chip: {
    marginRight: 0,
    height: 30,
  },
  chipText: { fontSize: 14, marginVertical: 0 },
  fab: {
    position: 'absolute',
    right: 16,
  },
});