// app/onboarding.jsx
import { useState, useRef, useCallback, useEffect } from 'react';
import {
  View, ScrollView, StyleSheet, useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Appbar, Text, Button, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const ONBOARDING_KEY = '@ankijapan/onboarding_seen';

const SLIDES = [
  {
    icon: 'hand-wave',
    color: '#6750A4',
    title: 'Добро пожаловать в AnkiJapan',
    description:
      'Изучайте японский с нуля: кана, словарь на 69 000 слов, колоды и повторения по системе FSRS — всё офлайн в одном приложении.',
  },
  {
    icon: 'grid',
    color: '#2196f3',
    title: 'Азбука',
    description:
      '92 знака каны (хирагана и катакана) с анимацией штрихов и озвучкой. В уроке листайте соседние знаки свайпом с 3D-переворотом, а «Показать по порядку» рисует штрихи по одному. Тренируйте написание через ML Kit.',
  },
  {
    icon: 'book-search',
    color: '#ff9800',
    title: 'Словарь',
    description:
      'Ищите по кандзи, кане, переводу и транскрипции. Ряды годзюона для хираганы и катаканы, включая звонкие: тап по ряду — весь ряд или один символ. Добавляйте свои слова и следите за счётчиком статей.',
  },
  {
    icon: 'cards',
    color: '#4caf50',
    title: 'Колоды и повторение',
    description:
      'Создавайте колоды из слов словаря. Карточки возвращаются по SRS-алгоритму FSRS — именно тогда, когда вы почти готовы забыть.',
  },
  {
    icon: 'trophy',
    color: '#ffb300',
    title: 'Тесты и достижения',
    description:
      'Проверяйте себя на тестах чтения, письма и с вариантами. Открывайте 48 достижений в 7 категориях и следите за прогрессом.',
  },
  {
    icon: 'rocket-launch',
    color: '#7c4dff',
    title: 'Готовы начать?',
    description:
      'Откройте вкладку «Азбука» и изучите первый знак. Всё остальное придёт с практикой. Удачи!',
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scrollRef = useRef(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    AsyncStorage.setItem(ONBOARDING_KEY, 'true').catch(() => {});
  }, []);

  const finish = useCallback(() => {
    router.back();
  }, [router]);

  const goNext = () => {
    if (currentIndex + 1 >= SLIDES.length) {
      finish();
      return;
    }
    const next = currentIndex + 1;
    setCurrentIndex(next);
    scrollRef.current?.scrollTo({ x: next * width, animated: true });
  };

  const onScroll = useCallback((e) => {
    const offset = e.nativeEvent.contentOffset.x;
    const idx = Math.round(offset / width);
    if (idx !== currentIndex) setCurrentIndex(idx);
  }, [currentIndex, width]);

  const isLast = currentIndex === SLIDES.length - 1;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.Content title="Знакомство" />
        {!isLast ? (
          <Appbar.Action
            icon="close"
            onPress={finish}
            accessibilityLabel="Закрыть онбординг"
          />
        ) : null}
      </Appbar.Header>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={styles.scroll}
      >
        {SLIDES.map((slide, i) => (
          <View key={i} style={[styles.slide, { width }]}>
            <View style={[styles.iconBox, { backgroundColor: slide.color + '22' }]}>
              <MaterialCommunityIcons
                name={slide.icon}
                size={80}
                color={slide.color}
              />
            </View>
            <Text variant="headlineSmall" style={styles.title}>
              {slide.title}
            </Text>
            <Text
              variant="bodyLarge"
              style={[styles.description, { color: theme.colors.onSurfaceVariant }]}
            >
              {slide.description}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor:
                    i === currentIndex
                      ? theme.colors.primary
                      : theme.colors.outlineVariant,
                  width: i === currentIndex ? 24 : 8,
                },
              ]}
            />
          ))}
        </View>
        <Button
          mode="contained"
          onPress={goNext}
          style={styles.nextBtn}
          contentStyle={styles.nextBtnContent}
        >
          {isLast ? 'Начать!' : 'Далее'}
        </Button>
        {!isLast ? (
          <Button mode="text" onPress={finish} style={styles.skipBtn}>
            Пропустить
          </Button>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flex: 1 },
  slide: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  iconBox: {
    width: 160,
    height: 160,
    borderRadius: 80,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 32,
  },
  title: {
    textAlign: 'center',
    fontWeight: '700',
    marginBottom: 16,
  },
  description: {
    textAlign: 'center',
    lineHeight: 26,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 16,
    alignItems: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 20,
    alignItems: 'center',
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  nextBtn: {
    alignSelf: 'stretch',
  },
  nextBtnContent: {
    paddingVertical: 6,
  },
  skipBtn: {
    marginTop: 4,
  },
});