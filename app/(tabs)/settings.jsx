// app/(tabs)/settings.jsx
import { useState } from 'react';
import { View, ScrollView, StyleSheet, Clipboard } from 'react-native';
import { useRouter } from 'expo-router';
import { useAudioPlayer } from 'expo-audio';
import {
  Appbar,
  List,
  RadioButton,
  Divider,
  useTheme,
  SegmentedButtons,
  IconButton,
  Text,
  Snackbar,
  Portal,
  Dialog,
  Button,
  Chip,
  TextInput,
} from 'react-native-paper';
import { useSettings } from '../../src/settings/SettingsContext';
import { useThemeMode } from '../../src/theme/ThemeContext';
import { VOICE_INFO } from '../../src/voicevox';
import { useVoicevox } from '../../src/voicevox/useVoicevox';
import { getCachedAudio } from '../../src/voicevox/audioCache';
import { recordEvent } from '../../src/stats';

const SAMPLE_TEXT = 'こんにちは。いい天気ですね。';

const GENDER_ICON = {
  'женский': 'gender-female',
  'мужской': 'gender-male',
};

const DONATE_PRESETS = [99, 199, 299, 499, 999];
const CARD_NUMBER_RAW = '2200701093840574';
const CARD_NUMBER_FORMATTED = '2200 7010 9384 0574';

function formatMoney(n) {
  if (!Number.isFinite(n) || n <= 0) return '0 ₽';
  return n.toLocaleString('ru-RU') + ' ₽';
}

export default function SettingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { voiceStyleId, setVoiceStyleId } = useSettings();
  const { mode, setMode } = useThemeMode();
  const voicevox = useVoicevox();
  const player = useAudioPlayer(null);
  const [testing, setTesting] = useState(null);
  const [snack, setSnack] = useState({ visible: false, message: '' });

  // Состояние диалога пожертвования
  const [donateOpen, setDonateOpen] = useState(false);
  const [selectedAmount, setSelectedAmount] = useState(199);
  const [customAmount, setCustomAmount] = useState('');

  const availableIds = voicevox.availableStyles.length > 0
    ? voicevox.availableStyles
    : Object.keys(VOICE_INFO).map(Number);

  const effectiveStyleId = availableIds.includes(voiceStyleId)
    ? voiceStyleId
    : availableIds[0];

  function handleSelectVoice(styleId) {
    if (styleId !== voiceStyleId) {
      recordEvent('voice_switch', { from: voiceStyleId, to: styleId });
    }
    setVoiceStyleId(styleId);
  }

  function handleSetMode(newMode) {
    if (newMode !== mode) {
      recordEvent('theme_switch', { from: mode, to: newMode });
    }
    setMode(newMode);
  }

  async function testVoice(styleId) {
    if (testing !== null) return;
    setTesting(styleId);
    recordEvent('voice_test', { styleId });
    try {
      const uri = await getCachedAudio(SAMPLE_TEXT, styleId);
      player.replace({ uri });
      player.play();
    } catch {
      setSnack({ visible: true, message: 'Этот голос недоступен' });
    } finally {
      setTesting(null);
    }
  }

  // ---------- Donate ----------

  const customNumber = parseInt(customAmount.replace(/\D/g, ''), 10);
  const currentAmount =
    customAmount.trim() && Number.isFinite(customNumber) && customNumber > 0
      ? customNumber
      : selectedAmount;

  const handlePresetSelect = (amount) => {
    setSelectedAmount(amount);
    setCustomAmount('');
  };

  const copyCardNumber = () => {
    try {
      Clipboard.setString(CARD_NUMBER_RAW);
      setSnack({ visible: true, message: 'Номер карты скопирован' });
    } catch {
      setSnack({ visible: true, message: 'Не удалось скопировать' });
    }
  };

  const handleTransfer = () => {
    try {
      Clipboard.setString(CARD_NUMBER_RAW);
      recordEvent('donate_click', { amount: currentAmount });
      setDonateOpen(false);
      setSnack({
        visible: true,
        message: `Номер карты скопирован. Откройте приложение банка и переведите ${formatMoney(currentAmount)}`,
      });
    } catch {
      setSnack({ visible: true, message: 'Не удалось скопировать реквизиты' });
    }
  };

  const openDonate = () => {
    recordEvent('donate_open', {});
    setDonateOpen(true);
  };

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.Content title="Настройки" />
      </Appbar.Header>
      <ScrollView>
        {/* ============ ПОДДЕРЖАТЬ РАЗРАБОТЧИКА — ПЕРВЫМ ============ */}
        <List.Section>
          <List.Subheader>Поддержать разработчика</List.Subheader>
          <List.Item
            title="Сказать спасибо"
            description="Добровольное пожертвование на развитие AnkiJapan"
            titleStyle={{ color: theme.colors.error, fontWeight: '600' }}
            left={(props) => (
              <List.Icon {...props} icon="heart" color={theme.colors.error} />
            )}
            right={(props) => <List.Icon {...props} icon="chevron-right" />}
            onPress={openDonate}
            style={{
              backgroundColor: theme.colors.errorContainer + '55',
              marginHorizontal: 12,
              borderRadius: 12,
            }}
          />
        </List.Section>

        <Divider />

        {/* ============ ГОЛОС ============ */}
        <List.Section>
          <List.Subheader>Голос озвучки (VOICEVOX)</List.Subheader>
          {availableIds.length === 0 ? (
            <Text
              variant="bodySmall"
              style={{
                color: theme.colors.onSurfaceVariant,
                paddingHorizontal: 16,
                paddingVertical: 8,
              }}
            >
              Загрузка доступных голосов…
            </Text>
          ) : (
            availableIds.map((styleIdNum) => {
              const id = String(styleIdNum);
              const info = VOICE_INFO[styleIdNum] || {
                character: `Голос ${id}`,
                gender: '—',
                style: '—',
              };
              const isTesting = testing === styleIdNum;
              const isDisabled = testing !== null && !isTesting;
              const isSelected = effectiveStyleId === styleIdNum;
              return (
                <List.Item
                  key={id}
                  title={`${info.character} — ${info.style}`}
                  titleStyle={{ fontWeight: isSelected ? '600' : 'normal' }}
                  description={() => (
                    <View style={styles.descRow}>
                      <IconButton
                        icon={GENDER_ICON[info.gender] || 'account'}
                        size={14}
                        style={styles.descIcon}
                        iconColor={theme.colors.onSurfaceVariant}
                      />
                      <Text
                        variant="bodySmall"
                        style={{ color: theme.colors.onSurfaceVariant }}
                      >
                        {info.gender} · {info.style}
                      </Text>
                    </View>
                  )}
                  left={() => (
                    <RadioButton
                      value={id}
                      status={isSelected ? 'checked' : 'unchecked'}
                      onPress={() => handleSelectVoice(styleIdNum)}
                    />
                  )}
                  right={() => (
                    <IconButton
                      icon="play-circle"
                      size={26}
                      onPress={() => testVoice(styleIdNum)}
                      loading={isTesting}
                      disabled={isDisabled}
                      iconColor={theme.colors.primary}
                    />
                  )}
                  onPress={() => handleSelectVoice(styleIdNum)}
                />
              );
            })
          )}
        </List.Section>

        <Divider />

        {/* ============ ТЕМА ============ */}
        <List.Section>
          <List.Subheader>Тема оформления</List.Subheader>
          <View style={styles.themeRow}>
            <SegmentedButtons
              value={mode}
              onValueChange={handleSetMode}
              buttons={[
                { value: 'system', label: 'Системная' },
                { value: 'light', label: 'Светлая' },
                { value: 'dark', label: 'Тёмная' },
              ]}
            />
          </View>
        </List.Section>

        <Divider />

        {/* ============ АНАЛИТИКА ============ */}
        <List.Section>
          <List.Subheader>Аналитика</List.Subheader>
          <List.Item
            title="Статистика"
            description="Прогресс, последние заходы, тесты"
            left={(props) => <List.Icon {...props} icon="chart-line" />}
            right={(props) => <List.Icon {...props} icon="chevron-right" />}
            onPress={() => router.push('/stats')}
          />
        </List.Section>
      </ScrollView>

      <Snackbar
        visible={snack.visible}
        onDismiss={() => setSnack({ visible: false, message: '' })}
        duration={3200}
      >
        {snack.message}
      </Snackbar>

      {/* Диалог пожертвования */}
      <Portal>
        <Dialog visible={donateOpen} onDismiss={() => setDonateOpen(false)}>
          <Dialog.Title>Спасибо за поддержку!</Dialog.Title>
          <Dialog.Content>
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant, marginBottom: 12 }}
            >
              AnkiJapan делается одним разработчиком. Любая сумма — это мотивация
              продолжать и делать приложение лучше.
            </Text>

            <Text variant="labelLarge" style={{ marginBottom: 8 }}>
              Выберите сумму
            </Text>

            <View style={styles.presetsRow}>
              {DONATE_PRESETS.map((amount) => (
                <Chip
                  key={amount}
                  selected={!customAmount.trim() && selectedAmount === amount}
                  onPress={() => handlePresetSelect(amount)}
                  showSelectedCheck={false}
                  style={styles.presetChip}
                >
                  {formatMoney(amount)}
                </Chip>
              ))}
            </View>

            <TextInput
              label="Своя сумма, ₽"
              value={customAmount}
              onChangeText={setCustomAmount}
              mode="outlined"
              keyboardType="number-pad"
              style={{ marginTop: 12, marginBottom: 12 }}
              placeholder="например, 150"
              left={<TextInput.Affix text="₽" />}
            />

            <Divider style={{ marginVertical: 8 }} />

            <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
              Реквизиты для перевода
            </Text>
            <Text variant="bodyMedium" style={{ marginTop: 2, letterSpacing: 0.5 }}>
              {CARD_NUMBER_FORMATTED}
            </Text>
            <Button
              mode="text"
              icon="content-copy"
              compact
              onPress={copyCardNumber}
              style={{ alignSelf: 'flex-start', marginTop: 4, marginLeft: -8 }}
            >
              Скопировать номер
            </Button>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDonateOpen(false)}>Отмена</Button>
            <Button
              mode="contained"
              icon="send"
              onPress={handleTransfer}
              disabled={!currentAmount || currentAmount <= 0}
            >
              Перевести {formatMoney(currentAmount)}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  themeRow: { paddingHorizontal: 16, paddingVertical: 8 },
  descRow: { flexDirection: 'row', alignItems: 'center', marginLeft: -8 },
  descIcon: { margin: 0, marginRight: 2 },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: { height: 32 },
});