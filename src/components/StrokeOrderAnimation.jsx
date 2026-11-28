// src/components/StrokeOrderAnimation.jsx
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, useTheme } from 'react-native-paper';
import Svg, { Path, Circle, G, Text as SvgText } from 'react-native-svg';
import { STROKE_META } from '../data/kanaStrokeMeta';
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

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const durationFor = (len) =>
  Math.round(Math.min(MAX_STROKE_MS, Math.max(MIN_STROKE_MS, (len / PEN_SPEED) * 1000)));

const DrawingStroke = memo(function DrawingStroke({ subpaths, lens, duration, delay, color, onDone }) {
  const total = useMemo(() => lens.reduce((a, b) => a + b, 0) || 1, [lens]);
  const frac = useMemo(() => {
    let acc = 0;
    return lens.map(l => { const f0 = acc / total; acc += l; return [f0, acc / total]; });
  }, [lens, total]);

  const [p, setP] = useState(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    let raf = 0, t0 = null, cancelled = false;
    setP(0);
    const tick = (now) => {
      if (cancelled) return;
      if (t0 === null) t0 = now;
      const elapsed = now - t0 - delay;
      if (elapsed <= 0) { raf = requestAnimationFrame(tick); return; }
      const prog = Math.min(1, elapsed / duration);
      setP(prog);
      if (prog < 1) raf = requestAnimationFrame(tick);
      else doneRef.current();
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelled = true; cancelAnimationFrame(raf); };
  }, [subpaths, lens, duration, delay]);

  return (
    <>
      {subpaths.map((sp, j) => {
        const [f0, f1] = frac[j];
        const local = f1 > f0 ? clamp01((p - f0) / (f1 - f0)) : 1;
        const offset = lens[j] * (1 - easeInOut(local));
        return (
          <Path
            key={j}
            d={sp}
            fill="none"
            stroke={color}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={[lens[j], DASH_GAP]}
            strokeDashoffset={offset}
          />
        );
      })}
    </>
  );
});

export default function StrokeOrderAnimation({ char, strokes, size = 220, showNumbers = true }) {
  const theme = useTheme();
  const n = strokes?.length || 0;

  // Каждый штрих разбит на независимые абсолютные субпути.
  const subpathsPerStroke = useMemo(
    () => (strokes || []).map(s => {
      const sp = strokeSubpaths(s.value);
      return sp.length ? sp : [s.value];
    }),
    [strokes]
  );
  const lensPerStroke = useMemo(
    () => subpathsPerStroke.map(sp => sp.map(d => Math.max(1, svgPathLength(d) * LEN_SCALE + LEN_PAD))),
    [subpathsPerStroke]
  );
  const strokeLen = useMemo(
    () => lensPerStroke.map(ls => ls.reduce((a, b) => a + b, 0)),
    [lensPerStroke]
  );

  const starts = useMemo(() => {
    const meta = STROKE_META[char] || [];
    return (strokes || []).map((s, i) => meta[i]?.start || svgPathStart(s.value));
  }, [char, strokes]);

  const [doneCount, setDoneCount] = useState(n);
  const [playing, setPlaying] = useState(false);
  const [everPlayed, setEverPlayed] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setDoneCount(strokes?.length || 0);
    setEverPlayed(false);
  }, [strokes]);

  useEffect(() => {
    if (playing && doneCount >= n) setPlaying(false);
  }, [playing, doneCount, n]);

  const play = useCallback(() => {
    if (playing || n === 0) return;
    setDoneCount(0);
    setPlaying(true);
    setEverPlayed(true);
  }, [playing, n]);

  const handleStrokeDone = useCallback(() => setDoneCount(prev => prev + 1), []);

  if (n === 0) return null;

  const activeIdx = playing && doneCount < n ? doneCount : -1;
  const numbersVisible = playing ? Math.min(doneCount + 1, n) : n;
  const accent = theme.colors.tertiary || theme.colors.primary;

  return (
    <View style={styles.container}>
      <Pressable onPress={play} disabled={playing} accessibilityRole="button" accessibilityLabel="Показать порядок написания">
        <Svg viewBox="0 0 1024 1024" width={size} height={size}>
          {subpathsPerStroke.map((sp, i) =>
            sp.map((d, j) => (
              <Path
                key={`g-${i}-${j}`}
                d={d}
                fill="none"
                stroke={theme.colors.outlineVariant}
                strokeWidth={GHOST_STROKE_WIDTH}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.32}
              />
            ))
          )}

          {subpathsPerStroke.map((sp, i) =>
            sp.map((d, j) => (
              <Path
                key={`d-${i}-${j}`}
                d={d}
                fill="none"
                stroke={theme.colors.primary}
                strokeWidth={STROKE_WIDTH}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={i < doneCount ? 1 : 0}
              />
            ))
          )}

          {activeIdx >= 0 && (
            <DrawingStroke
              key={`draw-${activeIdx}`}
              subpaths={subpathsPerStroke[activeIdx]}
              lens={lensPerStroke[activeIdx]}
              duration={durationFor(strokeLen[activeIdx])}
              delay={activeIdx === 0 ? FIRST_DELAY_MS : PAUSE_MS}
              color={theme.colors.primary}
              onDone={handleStrokeDone}
            />
          )}

          {showNumbers && starts.map((pt, i) => {
            if (!pt || i >= numbersVisible) return null;
            const dim = playing && i < doneCount;
            return (
              <G key={`num-${i}`} opacity={dim ? 0.45 : 1}>
                <Circle cx={pt.x} cy={pt.y} r={46} fill={theme.colors.primary} />
                <SvgText x={pt.x} y={pt.y + 19} fill={theme.colors.onPrimary} fontSize={56} fontWeight="bold" textAnchor="middle">
                  {i + 1}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      </Pressable>

      <View style={styles.dots}>
        {strokes.map((_, i) => {
          const filled = i < doneCount;
          const active = playing && i === doneCount;
          return (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor: filled ? theme.colors.primary : active ? accent : theme.colors.surfaceVariant,
                  opacity: filled ? 1 : active ? 0.95 : 0.6,
                  transform: [{ scale: active ? 1.3 : 1 }],
                },
              ]}
            />
          );
        })}
      </View>

      <Button
        mode="outlined"
        icon={playing ? 'progress-clock' : everPlayed ? 'replay' : 'play'}
        onPress={play}
        disabled={playing}
        style={styles.playButton}
      >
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