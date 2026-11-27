// app/word/edit.jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  View, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import {
  Appbar, Text, TextInput, Button, useTheme, Snackbar, HelperText,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  addUserWord, updateUserWord, getUserWordById, deleteUserWord,
} from '../../src/userDict';
import { recordEvent } from '../../src/stats';

export default function WordEditScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const isEdit = typeof id === 'string' && id.length > 0;

  const [kanji, setKanji] = useState('');
  const [kana, setKana] = useState('');
  const [gloss, setGloss] = useState('');
  const [notes, setNotes] = useState('');
  const [pitch, setPitch] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [snack, setSnack] = useState({ visible: false, message: '' });

  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;
    (async () => {
      const w = await getUserWordById(id);
      if (cancelled) return;
      if (!w) {
        setSnack({ visible: true, message: 'Слово не найдено' });
        setLoading(false);
        return;
      }
      setKanji(w.kanji?.[0] || '');
      setKana(w.kana?.[0] || '');
      setGloss(w.gloss_ru || '');
      setNotes(w.notes || '');
      setPitch(w.pitch || '');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [id, isEdit]);

  const kanaEmpty = kana.trim().length === 0;
  const glossEmpty = gloss.trim().length === 0;
  const canSave = !kanaEmpty && !glossEmpty && !saving && !loading;

  const onSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const payload = { kanji, kana, gloss_ru: gloss, notes, pitch };
      if (isEdit) {
        await updateUserWord(id, payload);
        recordEvent('user_word_updated', { id });
      } else {
        const newId = await addUserWord(payload);
        recordEvent('user_word_added', { id: newId });
      }
      router.back();
    } catch (e) {
      setSnack({
        visible: true,
        message: String(e?.message || 'Не удалось сохранить'),
      });
    } finally {
      setSaving(false);
    }
  };

  const performDelete = async () => {
    setSaving(true);
    try {
      await deleteUserWord(id);
      recordEvent('user_word_deleted', { id });
      router.back();
    } catch {
      setSnack({ visible: true, message: 'Не удалось удалить' });
    } finally {
      setSaving(false);
    }
  };

  const onDelete = () => {
    Alert.alert(
      'Удалить слово?',
      'Это действие нельзя отменить.',
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Удалить', style: 'destructive', onPress: performDelete },
      ]
    );
  };

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title={isEdit ? 'Изменить слово' : 'Новое слово'} />
        {isEdit && (
          <Appbar.Action
            icon="trash-can-outline"
            onPress={onDelete}
            disabled={saving || loading}
          />
        )}
      </Appbar.Header>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <TextInput
            label="Кандзи (необязательно)"
            value={kanji}
            onChangeText={setKanji}
            mode="outlined"
            placeholder="水"
            style={styles.input}
            disabled={saving || loading}
          />
          <TextInput
            label="Кана *"
            value={kana}
            onChangeText={setKana}
            mode="outlined"
            placeholder="みず"
            style={styles.input}
            disabled={saving || loading}
            error={kanaEmpty && kana.length > 0}
          />
          {kanaEmpty && kana.length > 0 && (
            <HelperText type="error" visible>
              Укажите чтение (каной)
            </HelperText>
          )}
          <TextInput
            label="Перевод *"
            value={gloss}
            onChangeText={setGloss}
            mode="outlined"
            placeholder="вода"
            style={styles.input}
            multiline
            disabled={saving || loading}
            error={glossEmpty && gloss.length > 0}
          />
          {glossEmpty && gloss.length > 0 && (
            <HelperText type="error" visible>
              Укажите перевод
            </HelperText>
          )}
          <TextInput
            label="Тон (H-L-L, необязательно)"
            value={pitch}
            onChangeText={setPitch}
            mode="outlined"
            placeholder="HL"
            style={styles.input}
            autoCapitalize="characters"
            disabled={saving || loading}
          />
          <TextInput
            label="Заметки (необязательно)"
            value={notes}
            onChangeText={setNotes}
            mode="outlined"
            style={styles.input}
            multiline
            numberOfLines={4}
            disabled={saving || loading}
          />

          <Button
            mode="contained"
            icon="check"
            onPress={onSave}
            loading={saving}
            disabled={!canSave}
            style={styles.saveBtn}
          >
            {isEdit ? 'Сохранить' : 'Добавить слово'}
          </Button>

          <Text
            variant="bodySmall"
            style={{
              color: theme.colors.onSurfaceVariant,
              marginTop: 12,
              textAlign: 'center',
            }}
          >
            Свои слова живут отдельно от встроенного словаря и участвуют в поиске.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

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
  content: { padding: 16 },
  input: { marginBottom: 8 },
  saveBtn: { marginTop: 16 },
});