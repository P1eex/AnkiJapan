// src/components/StrokeOrderAnimation.jsx
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, useTheme } from 'react-native-paper';
import Svg, { Path, Circle, G, Text as SvgText } from 'react-native-svg';
import { STROKE_META } from '../data/kanaStrokeMeta';
import { STROKES_BY_CHAR } from '../data/kanaStrokes';
import { svgPathLength, svgPathStart, strokeSubpaths } from '../utils/svgPathLength';

const STROKE_WIDTH = 8;
const GHOST_STROKE_WIDTH = 8;
const PEN_SPEED = 950;
const MIN_STROKE_MS = 240;
const MAX_STROKE_MS = 1150;
const PAUSE_MS = 300;
const FIRST_DELAY_MS = 260;
const LEN_SCALE = 1.06;
const LEN_PAD = 4;
const DASH_GAP = 1000000;
const VB = 1024;

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const durationFor = (len) =>
  Math.round(Math.min(MAX_STROKE_MS, Math.max(MIN_STROKE_MS, (len / PEN_SPEED) * 1000)));

const DrawingStroke = memo(function DrawingStroke({ d, len, duration, delay, color, onDone, transform }) {
  const [offset, setOffset] = useState(len);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    let raf = 0, t0 = null, cancelled = false;
    setOffset(len);
    const tick = (now) => {
      if (cancelled) return;
      if (t0 === null) t0 = now;
      const elapsed = now - t0 - delay;
      if (elapsed <= 0) { raf = requestAnimationFrame(tick); return; }
      const p = Math.min(1, elapsed / duration);
      setOffset(len * (1 - easeInOut(p)));
      if (p < 1) raf = requestAnimationFrame(tick);
      else doneRef.current();
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelled = true; cancelAnimationFrame(raf); };
  }, [d, len, duration, delay]);

  return (
    <G transform={transform || undefined}>
      <Path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={STROKE_WIDTH}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={[len, DASH_GAP]}
        strokeDashoffset={offset}
      />
    </G>
  );
});

// Раскладка слога: первый символ обычный, второй — маленький справа-снизу
function layoutFor(chars) {
  if (chars.length === 1) return [{ scale: 1, tx: 0, ty: 0 }];
  if (chars.length === 2) {
    return [
      { scale: 0.66, tx: 0, ty: 150 },
      { scale: 0.40, tx: 610, ty: 560 },
    ];
  }
  const s = 1 / chars.length;
  return chars.map((_, i) => ({ scale: s, tx: i * VB * s, ty: VB * (1 - s) / 2 }));
}

export default function StrokeOrderAnimation({ char, strokes, size = 220, showNumbers = true }) {
  const theme = useTheme();

  const items = useMemo(() => {
    const chars = Array.from(char || '');
    const units = strokes
      ? [{ char, strokes, tf: null }]
      : chars.map((c, i) => ({
          char: c,
          strokes: STROKES_BY_CHAR[c]?.strokes || [],
          tf: layoutFor(chars)[i],
        }));
    const out = [];
    for (const u of units) {
      const tf = u.tf;
      const transform = tf ? `translate(${tf.tx} ${tf.ty}) scale(${tf.scale})` : null;
      const meta = STROKE_META[u.char] || [];
      u.strokes.forEach((s, i) => {
        const subs = strokeSubpaths(s.value);
        const list = subs.length ? subs : [s.value];
        const rawStart = meta[i]?.start || svgPathStart(s.value);
        list.forEach((d, j) => {
          out.push({
            d,
            len: Math.max(1, svgPathLength(d) * LEN_SCALE + LEN_PAD),
            transform,
            scale: tf ? tf.scale : 1,
            start: j === 0 && rawStart
              ? { x: (tf ? tf.tx : 0) + (tf ? tf.scale : 1) * rawStart.x,
                  y: (tf ? tf.ty : 0) + (tf ? tf.scale : 1) * rawStart.y }
              : null,
          });
        });
      });
    }
    return out;
  }, [char, strokes]);

  const n = items.length;
  const [doneCount, setDoneCount] = useState(n);
  const [playing, setPlaying] = useState(false);
  const [everPlayed, setEverPlayed] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setDoneCount(items.length);
    setEverPlayed(false);
  }, [items]);

  useEffect(() => {
    if (playing && doneCount >= n) setPlaying(false);
  }, [playing, doneCount, n]);

  const play = useCallback(() => {
    if (playing || n === 0) return;
    setDoneCount(0);
    setPlaying(true);
    setEverPlayed(true);
  }, [playing, n]);

  const handleDone = useCallback(() => setDoneCount(p => p + 1), []);

  if (n === 0) return null;

  const activeIdx = playing && doneCount < n ? doneCount : -1;
  const numbersVisible = playing ? Math.min(doneCount + 1, n) : n;
  const accent = theme.colors.tertiary || theme.colors.primary;

  return (
    <View style={styles.container}>
      <Pressable onPress={play} disabled={playing} accessibilityRole="button" accessibilityLabel="Показать порядок написания">
        <Svg viewBox={`0 0 ${VB} ${VB}`} width={size} height={size}>
          {items.map((it, i) => (
            <G key={`g-${i}`} transform={it.transform || undefined}>
              <Path d={it.d} fill="none" stroke={theme.colors.outlineVariant}
                strokeWidth={GHOST_STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" opacity={0.32} />
            </G>
          ))}
          {items.map((it, i) => (
            <G key={`d-${i}`} transform={it.transform || undefined}>
              <Path d={it.d} fill="none" stroke={theme.colors.primary}
                strokeWidth={STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round"
                opacity={i < doneCount ? 1 : 0} />
            </G>
          ))}
          {activeIdx >= 0 && (
            <DrawingStroke
              key={`a-${activeIdx}`}
              d={items[activeIdx].d}
              len={items[activeIdx].len}
              duration={durationFor(items[activeIdx].len)}
              delay={activeIdx === 0 ? FIRST_DELAY_MS : PAUSE_MS}
              color={theme.colors.primary}
              onDone={handleDone}
              transform={items[activeIdx].transform}
            />
          )}
          {showNumbers && items.map((it, i) => {
            if (!it.start || i >= numbersVisible) return null;
            const dim = playing && i < doneCount;
            const r = 46 * it.scale;
            return (
              <G key={`n-${i}`} opacity={dim ? 0.45 : 1}>
                <Circle cx={it.start.x} cy={it.start.y} r={r} fill={theme.colors.primary} />
                <SvgText x={it.start.x} y={it.start.y + r * 0.42} fill={theme.colors.onPrimary}
                  fontSize={56 * it.scale} fontWeight="bold" textAnchor="middle">
                  {i + 1}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      </Pressable>

      <View style={styles.dots}>
        {items.map((_, i) => {
          const filled = i < doneCount;
          const active = playing && i === doneCount;
          return (
            <View key={i} style={[styles.dot, {
              backgroundColor: filled ? theme.colors.primary : active ? accent : theme.colors.surfaceVariant,
              opacity: filled ? 1 : active ? 0.95 : 0.6,
              transform: [{ scale: active ? 1.3 : 1 }],
            }]} />
          );
        })}
      </View>

      <Button mode="outlined" icon={playing ? 'progress-clock' : everPlayed ? 'replay' : 'play'}
        onPress={play} disabled={playing} style={styles.playButton}>
        {playing ? `Штрих ${Math.min(doneCount + 1, n)} из ${n}` : everPlayed ? 'Повторить' : 'Показать по порядку'}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', marginVertical: 16 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 12, marginTop: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  playButton: { marginTop: 10 },
});