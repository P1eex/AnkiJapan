// app/deck-card/edit.jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  View, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import {
  Appbar, Text, TextInput, Button, useTheme, Snackbar, HelperText,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addCard, getCardById, updateCard, deleteCard } from '../../src/decks';
import { kanaToRomaji, kanaToCyrillic } from '../../src/utils/transliterate';

export default function DeckCardEditScreen() {
  const { deckId, id } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const isEdit = typeof id === 'string' && id.length > 0;

  const [front, setFront] = useState('');
  const [katakana, setKatakana] = useState('');
  const [kanji, setKanji] = useState('');
  const [back, setBack] = useState('');
  const [pitch, setPitch] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [snack, setSnack] = useState({ visible: false, message: '' });

  useEffect(() => {
    if (!isEdit) return;
    (async () => {
      const card = await getCardById(id);
      if (!card) {
        setSnack({ visible: true, message: 'Карточка не найдена' });
        setLoading(false);
        return;
      }
      setFront(card.front || '');
      setKatakana(card.katakana || '');
      setKanji(card.kanji || '');
      setBack(card.back || '');
      setPitch(card.pitch || '');
      setNotes(card.notes || '');
      setLoading(false);
    })();
  }, [id, isEdit]);

  const frontEmpty = front.trim().length === 0;
  const backEmpty = back.trim().length === 0;
  const canSave = !frontEmpty && !backEmpty && !saving && !loading && !deleting;

  const transcriptions = useMemo(() => {
    const f = front.trim();
    if (!f) return '';
    const r = kanaToRomaji(f);
    const c = kanaToCyrillic(f);
    if (r && c) return `${r} · ${c}`;
    return r || c || '';
  }, [front]);

  const onSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const payload = {
        front: front.trim(),
        back: back.trim(),
        reading: front.trim(),
        kanji: kanji.trim() || null,
        katakana: katakana.trim() || null,
        pitch: pitch.trim() || null,
        notes: notes.trim() || null,
      };
      if (isEdit) {
        await updateCard(id, payload);
      } else {
        if (!deckId) throw new Error('Не указана колода');
        await addCard({ deckId: String(deckId), ...payload, source: 'manual' });
      }
      router.back();
    } catch (e) {
      setSnack({ visible: true, message: String(e?.message || 'Не удалось сохранить') });
    } finally {
      setSaving(false);
    }
  };

  const performDelete = async () => {
    setDeleting(true);
    try {
      await deleteCard(id);
      router.back();
    } catch {
      setSnack({ visible: true, message: 'Не удалось удалить' });
    } finally {
      setDeleting(false);
    }
  };

  const onDelete = () => {
    Alert.alert(
      'Удалить карточку?',
      'Карточка и её история повторений будут удалены.',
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
        <Appbar.Content title={isEdit ? 'Карточка' : 'Новая карточка'} />
        {isEdit ? (
          <Appbar.Action
            icon="trash-can-outline"
            onPress={onDelete}
            disabled={deleting || loading || saving}
          />
        ) : null}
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
            label="Кана *"
            value={front}
            onChangeText={setFront}
            mode="outlined"
            placeholder="みず"
            style={styles.input}
            disabled={saving || loading || deleting}
            autoFocus={!isEdit}
          />
          {transcriptions ? (
            <HelperText type="info" visible style={styles.infoText}>
              {transcriptions}
            </HelperText>
          ) : null}
          {frontEmpty && front.length > 0 ? (
            <HelperText type="error" visible>Укажите кану</HelperText>
          ) : null}

          <TextInput
            label="Катакана (необязательно)"
            value={katakana}
            onChangeText={setKatakana}
            mode="outlined"
            placeholder="ミズ"
            style={styles.input}
            disabled={saving || loading || deleting}
          />
          <TextInput
            label="Кандзи (необязательно)"
            value={kanji}
            onChangeText={setKanji}
            mode="outlined"
            placeholder="水"
            style={styles.input}
            disabled={saving || loading || deleting}
          />
          <TextInput
            label="Перевод *"
            value={back}
            onChangeText={setBack}
            mode="outlined"
            placeholder="вода"
            style={styles.input}
            multiline
            disabled={saving || loading || deleting}
          />
          {backEmpty && back.length > 0 ? (
            <HelperText type="error" visible>Укажите перевод</HelperText>
          ) : null}

          <TextInput
            label="Тон (H-L-L, необязательно)"
            value={pitch}
            onChangeText={setPitch}
            mode="outlined"
            placeholder="HL"
            style={styles.input}
            autoCapitalize="characters"
            disabled={saving || loading || deleting}
          />
          <TextInput
            label="Заметки (необязательно)"
            value={notes}
            onChangeText={setNotes}
            mode="outlined"
            style={styles.input}
            multiline
            numberOfLines={4}
            disabled={saving || loading || deleting}
          />

          <Button
            mode="contained"
            icon="check"
            onPress={onSave}
            loading={saving}
            disabled={!canSave}
            style={styles.saveBtn}
          >
            {isEdit ? 'Сохранить' : 'Добавить карточку'}
          </Button>

          {isEdit ? (
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant, marginTop: 12, textAlign: 'center' }}
            >
              Прогресс SRS (due, повторения, стабильность) сохраняется.
            </Text>
          ) : null}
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
  infoText: { marginTop: -8, marginBottom: 6 },
  saveBtn: { marginTop: 16 },
});