// src/components/KanaRowPicker.jsx
import { memo, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, Dialog, IconButton, Portal, SegmentedButtons, Text, useTheme } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ROWS } from '../dict/rows';
import { kanaToRomaji } from '../utils/transliterate';

const RowTile = memo(function RowTile({ tile, active, selectedChar, onPress, theme }) {
  const preview = active && selectedChar ? selectedChar : tile.preview;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[
        styles.tile,
        {
          backgroundColor: active ? theme.colors.primary : theme.colors.surfaceVariant,
          borderColor: active ? theme.colors.primary : theme.colors.outlineVariant,
        },
      ]}
    >
      <Text style={[styles.tilePreview, { color: active ? theme.colors.onPrimary : theme.colors.onSurface }]}>
        {preview}
      </Text>
      <Text style={[styles.tileName, { color: active ? theme.colors.onPrimary : theme.colors.onSurfaceVariant }]}>
        {active && selectedChar ? kanaToRomaji(selectedChar) : tile.name}
      </Text>
    </Pressable>
  );
});

export default function KanaRowPicker({ value, onChange }) {
  const theme = useTheme();
  const [type, setType] = useState(value?.type || 'hiragana');
  const [showVoiced, setShowVoiced] = useState(true);
  const [expanded, setExpanded] = useState(true);
  const [modalTile, setModalTile] = useState(null);

  const groups = ROWS[type];
  const activeRow = value?.type === type ? value.row : null;
  const activeChar = value?.type === type ? value.char || null : null;

  const switchType = (t) => {
    setType(t);
    if (value && value.type !== t) onChange({ type: t, row: value.row, char: value.char || null });
  };

  const openTile = (tile) => setModalTile(tile);
  const closeModal = () => setModalTile(null);

  const pickWholeRow = () => {
    if (!modalTile) return;
    onChange({ type, row: modalTile.row, char: null });
    closeModal();
  };
  const pickChar = (c) => {
    if (!modalTile) return;
    onChange({ type, row: modalTile.row, char: c });
    closeModal();
  };
  const clearRow = () => {
    onChange(null);
    closeModal();
  };

  const visibleVoiced = useMemo(() => (showVoiced ? groups.voiced : []), [showVoiced, groups]);
  const modalActive = modalTile && activeRow === modalTile.row;

  return (
    <View style={[styles.wrap, { borderColor: theme.colors.outlineVariant, backgroundColor: theme.colors.elevation?.level1 || theme.colors.surface }]}>
      <View style={styles.head}>
        <SegmentedButtons
          value={type}
          onValueChange={switchType}
          density="small"
          style={styles.seg}
          buttons={[
            { value: 'hiragana', label: 'あ Хирагана' },
            { value: 'katakana', label: 'ア Катакана' },
          ]}
        />
        <Chip
          compact
          selected={showVoiced}
          showSelectedCheck={false}
          icon={showVoiced ? 'filter-variant' : 'filter-variant-remove'}
          onPress={() => setShowVoiced(v => !v)}
          style={styles.chip}
          textStyle={styles.chipText}
        >
          Звонкие{groups.voiced.length ? ` · ${groups.voiced.length}` : ''}
        </Chip>
        <IconButton
          icon={expanded ? 'chevron-up' : 'chevron-down'}
          size={20}
          onPress={() => setExpanded(e => !e)}
          style={styles.collapse}
          accessibilityLabel={expanded ? 'Свернуть ряды' : 'Развернуть ряды'}
        />
      </View>

      {expanded && (
        <View style={styles.body}>
          <View style={styles.grid}>
            {groups.basic.map(t => (
              <RowTile
                key={t.row}
                tile={t}
                active={activeRow === t.row}
                selectedChar={activeRow === t.row ? activeChar : null}
                onPress={() => openTile(t)}
                theme={theme}
              />
            ))}
          </View>

          {visibleVoiced.length > 0 && (
            <>
              <View style={styles.divider}>
                <MaterialCommunityIcons name="volume-vibrate" size={12} color={theme.colors.onSurfaceVariant} />
                <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Звонкие и полузвонкие
                </Text>
              </View>
              <View style={styles.grid}>
                {visibleVoiced.map(t => (
                  <RowTile
                    key={t.row}
                    tile={t}
                    active={activeRow === t.row}
                    selectedChar={activeRow === t.row ? activeChar : null}
                    onPress={() => openTile(t)}
                    theme={theme}
                  />
                ))}
              </View>
            </>
          )}
        </View>
      )}

      <Portal>
        <Dialog visible={!!modalTile} onDismiss={closeModal} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>
            {modalTile ? `${modalTile.name} · ${modalTile.preview}` : ''}
          </Dialog.Title>
          <Dialog.ScrollArea style={styles.dialogScroll}>
            <ScrollView contentContainerStyle={styles.dialogBody}>
              <Button
                mode={modalActive && !activeChar ? 'contained' : 'contained-tonal'}
                icon="select-all"
                onPress={pickWholeRow}
                style={styles.wholeBtn}
                contentStyle={styles.wholeContent}
              >
                Весь ряд ({modalTile?.chars.length || 0})
              </Button>

              <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant, marginTop: 12, marginBottom: 8 }}>
                Или выберите символ:
              </Text>

              <View style={styles.charGrid}>
                {(modalTile?.chars || []).map(c => {
                  const sel = modalActive && activeChar === c;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => pickChar(c)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: sel }}
                      style={[
                        styles.charChip,
                        {
                          backgroundColor: sel ? theme.colors.primary : theme.colors.surfaceVariant,
                          borderColor: sel ? theme.colors.primary : theme.colors.outlineVariant,
                        },
                      ]}
                    >
                      <Text style={[styles.charBig, { color: sel ? theme.colors.onPrimary : theme.colors.onSurface }]}>{c}</Text>
                      <Text style={[styles.charSmall, { color: sel ? theme.colors.onPrimary : theme.colors.onSurfaceVariant }]}>
                        {kanaToRomaji(c)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions>
            {modalActive ? (
              <Button onPress={clearRow} textColor={theme.colors.error}>Сбросить</Button>
            ) : null}
            <Button onPress={closeModal}>Закрыть</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 10, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  seg: { flex: 1 },
  chip: { height: 32 },
  chipText: { fontSize: 11 },
  collapse: { margin: 0 },
  body: { marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5, alignItems: 'center', minWidth: 64 },
  tilePreview: { fontSize: 13, lineHeight: 17, letterSpacing: 1 },
  tileName: { fontSize: 9, marginTop: 1 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, marginBottom: 6 },
  dialog: { borderRadius: 16 },
  dialogTitle: { fontSize: 18 },
  dialogScroll: { paddingHorizontal: 0, borderTopWidth: 0, borderBottomWidth: 0 },
  dialogBody: { paddingHorizontal: 20, paddingBottom: 8 },
  wholeBtn: { borderRadius: 10 },
  wholeContent: { paddingVertical: 4 },
  charGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  charChip: { borderWidth: 1, borderRadius: 12, width: 64, paddingVertical: 8, alignItems: 'center' },
  charBig: { fontSize: 24, lineHeight: 30 },
  charSmall: { fontSize: 11, marginTop: 2 },
});