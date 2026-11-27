// src/achievements/AchievementContext.jsx
import {
  createContext, useContext, useState, useCallback, useEffect, useRef,
} from 'react';
import {
  View, StyleSheet, AppState, Animated, Pressable,
} from 'react-native';
import { Text, useTheme, Portal } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { checkAchievements, TIER_INFO } from './index';
import { subscribeTrigger } from './trigger';

const Ctx = createContext({ trigger: () => {} });

const CHECK_INTERVAL_MS = 25000;
const FIRST_CHECK_MS = 3000;
const THROTTLE_MS = 800;
const TOAST_DURATION_MS = 4500;

// ---------- Один тост ----------

function AchievementToast({ achievement, theme, onDone }) {
  const slide = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const timer = useRef(new Animated.Value(0)).current;
  const finishedRef = useRef(false);
  const tier = TIER_INFO[achievement.tier] || TIER_INFO.bronze;

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    Animated.timing(slide, {
      toValue: 0,
      duration: 260,
      useNativeDriver: true,
    }).start(() => onDone?.());
  }, [slide, onDone]);

  useEffect(() => {
    // Появление
    Animated.spring(slide, {
      toValue: 1,
      useNativeDriver: true,
      friction: 7,
      tension: 55,
    }).start();

    // Таймер-полоска
    Animated.timing(timer, {
      toValue: 1,
      duration: TOAST_DURATION_MS,
      useNativeDriver: false,
    }).start();

    // Пульс иконки
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 750, useNativeDriver: true }),
      ])
    );
    pulseLoop.start();

    // Автоскрытие
    const t = setTimeout(finish, TOAST_DURATION_MS);

    return () => {
      clearTimeout(t);
      pulseLoop.stop();
    };
  }, [slide, pulse, timer, finish]);

  const translateY = slide.interpolate({
    inputRange: [0, 1],
    outputRange: [260, 0],
  });
  const opacity = slide;
  const scaleIn = slide.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.85, 1.03, 1],
  });
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.12],
  });
  const timerWidth = timer.interpolate({
    inputRange: [0, 1],
    outputRange: ['100%', '0%'],
  });

  return (
    <Pressable onPress={finish} style={styles.toastPressable}>
      <Animated.View
        style={[
          styles.toast,
          {
            backgroundColor: theme.colors.elevation?.level3 || theme.colors.surface,
            borderColor: tier.color,
            transform: [{ translateY }, { scale: scaleIn }],
            opacity,
          },
        ]}
      >
        {/* Полупрозрачная подсветка в тон tier */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tier.color + '14', borderRadius: 16 },
          ]}
        />

        {/* Блёстки */}
        <MaterialCommunityIcons
          name="star-four-points"
          size={14}
          color={tier.color}
          style={[styles.sparkle, { top: 8, right: 64, opacity: 0.8 }]}
        />
        <MaterialCommunityIcons
          name="star-four-points"
          size={9}
          color={tier.color}
          style={[styles.sparkle, { top: 22, right: 44, opacity: 0.55 }]}
        />
        <MaterialCommunityIcons
          name="star-four-points"
          size={7}
          color={tier.color}
          style={[styles.sparkle, { top: 12, right: 28, opacity: 0.4 }]}
        />

        <View style={styles.toastContent}>
          {/* Иконка с пульсом */}
          <Animated.View
            style={[
              styles.badge,
              { backgroundColor: tier.color + '22', transform: [{ scale: pulseScale }] },
            ]}
          >
            <MaterialCommunityIcons name={achievement.icon} size={30} color={tier.color} />
          </Animated.View>

          <View style={{ flex: 1, marginLeft: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                style={[styles.label, { color: tier.color }]}
                numberOfLines={1}
              >
                🏆 НОВОЕ ДОСТИЖЕНИЕ
              </Text>
              <View style={[styles.tierChip, { borderColor: tier.color }]}>
                <Text style={{ color: tier.color, fontSize: 9, fontWeight: '800', letterSpacing: 0.3 }}>
                  {tier.label.toUpperCase()}
                </Text>
              </View>
            </View>
            <Text
              style={[styles.title, { color: theme.colors.onSurface }]}
              numberOfLines={1}
            >
              {achievement.title}
            </Text>
            <Text
              style={[styles.description, { color: theme.colors.onSurfaceVariant }]}
              numberOfLines={1}
            >
              {achievement.description}
            </Text>
          </View>
        </View>

        {/* Таймер */}
        <View style={styles.timerTrack}>
          <Animated.View
            style={[
              styles.timerFill,
              { backgroundColor: tier.color, width: timerWidth },
            ]}
          />
        </View>
      </Animated.View>
    </Pressable>
  );
}

// ---------- Провайдер ----------

export function AchievementProvider({ children }) {
  const theme = useTheme();
  const [queue, setQueue] = useState([]);
  const runningRef = useRef(false);
  const lastCheckRef = useRef(0);

  const trigger = useCallback(async () => {
    if (runningRef.current) return;
    if (Date.now() - lastCheckRef.current < THROTTLE_MS) return;
    runningRef.current = true;
    lastCheckRef.current = Date.now();
    try {
      const newOnes = await checkAchievements();
      if (newOnes.length > 0) {
        setQueue(prev => [...prev, ...newOnes]);
      }
    } catch (e) {
      console.warn('[achievement] check failed:', String(e?.message || e));
    } finally {
      runningRef.current = false;
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(trigger, FIRST_CHECK_MS);
    return () => clearTimeout(t);
  }, [trigger]);

  useEffect(() => {
    const i = setInterval(trigger, CHECK_INTERVAL_MS);
    return () => clearInterval(i);
  }, [trigger]);

  useEffect(() => {
    const unsub = subscribeTrigger(trigger);
    return unsub;
  }, [trigger]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') trigger();
    });
    return () => sub.remove();
  }, [trigger]);

  const current = queue[0];

  const handleDone = useCallback(() => {
    setQueue(prev => prev.slice(1));
  }, []);

  return (
    <Ctx.Provider value={{ trigger }}>
      {children}
      {current ? (
        <Portal>
          <View style={styles.overlay} pointerEvents="box-none">
            <AchievementToast
              key={`${current.id}-${current.earned_at || 0}`}
              achievement={current}
              theme={theme}
              onDone={handleDone}
            />
          </View>
        </Portal>
      ) : null}
    </Ctx.Provider>
  );
}

export const useAchievements = () => useContext(Ctx);

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 90,
  },
  toastPressable: {
    marginBottom: 8,
  },
  toast: {
    borderRadius: 16,
    borderWidth: 2,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 10,
  },
  toastContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  description: {
    fontSize: 12,
    marginTop: 1,
  },
  tierChip: {
    marginLeft: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
    borderWidth: 1,
  },
  timerTrack: {
    height: 3,
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  timerFill: {
    height: 3,
  },
  sparkle: {
    position: 'absolute',
  },
});