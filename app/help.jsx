// app/help.jsx
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, View, StyleSheet } from 'react-native';
import { Appbar, Text, Button, Divider, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';

const HELP_CONTENT = {
  index: {
    title: 'Азбука',
    icon: 'grid',
    color: '#2196f3',
    intro: 'Изучайте 92 знака каны — хирагану и катакану. С анимацией штрихов, озвучкой и тренировкой письма.',
    sections: [
      { icon: 'gesture-tap', title: 'Открыть урок символа',
        text: 'Тапните на любой символ — откроется урок с порядком написания и примерами слов. «Показать по порядку» рисует штрихи по одному с номерами стартовых точек; тап по знаку или «Повторить» запускает анимацию заново, точки под знаком показывают прогресс.' },
      { icon: 'gesture-swipe-horizontal', title: 'Листание символов',
        text: 'В уроке свайп влево/вправо или кнопки внизу переключают на соседний знак с 3D-переворотом страницы. В шапке видна позиция (например, 12 / 92). У первого и последнего знака соответствующая кнопка недоступна.' },
      { icon: 'arrow-left', title: 'Возврат к списку',
        text: 'Кнопка «Назад» возвращает в Азбуку ровно на то место, откуда вы открыли символ — прокрутка списка сохраняется.' },
      { icon: 'checkbox-multiple-marked-outline', title: 'Режим выбора',
        text: 'Кнопка «Выбрать» вверху — множественный выбор символов. После выбора запустите тест или тренировку письма только по ним.' },
      { icon: 'play-circle', title: 'Тест чтения',
        text: '10 вопросов с 4 вариантами ромадзи. Показывает, помните ли вы, как читается символ.' },
      { icon: 'pencil', title: 'Тест письма',
        text: 'Напишите символ пальцем — ML Kit распознает и оценит: отлично, близко или мимо. Сравнение с эталоном.' },
      { icon: 'volume-medium', title: 'Озвучка',
        text: 'Иконка динамика в углу каждого символа — послушать произношение (VOICEVOX, офлайн).' },
      { icon: 'fire', title: 'Прогресс',
        text: 'Символы отмечаются «изученными», когда вы проходите урок. Прогресс виден на полосе под селектором хирагана/катакана.' },
    ],
  },
  dictionary: {
    title: 'Словарь',
    icon: 'book-search',
    color: '#ff9800',
    intro: '69 000 статей с русским переводом, транскрипцией и тональным ударением. Офлайн.',
    sections: [
      { icon: 'magnify', title: 'Поиск',
        text: 'Вводите кандзи (水), кану (みず) или перевод (вода). Работает и транскрипция: ромадзи (mizu, kimi) и кириллица (мидзу, кими) автоматически переводятся в кану.' },
      { icon: 'sort-alphabetical-ascending', title: 'Порядок результатов',
        text: 'Сначала идут точные совпадения, потом слова, начинающиеся с запроса, затем содержащие его внутри, и только в конце — совпадения по переводу.' },
      { icon: 'history', title: 'История поиска',
        text: 'Недавние 10 запросов сохраняются и видны над рядами годзюона. Тап по запросу — повторить, «Очистить» — сбросить историю.' },
      { icon: 'view-grid-outline', title: 'Ряды годзюона',
        text: 'Переключатель «Хирагана / Катакана» и фильтр «Звонкие» вверху. Тапните на ряд — откроется выбор: «Весь ряд» (все слова) или конкретный символ (только его слова). Доступны и звонкие/полузвонкие ряды (г, дз, д, б, п) для обеих азбук.' },
      { icon: 'counter', title: 'Счётчик слов',
        text: 'Под кнопками показано общее число статей в словаре, а при активном фильтре — сколько найдено.' },
      { icon: 'playlist-plus', title: 'В колоду',
        text: 'Раскройте слово тапом → «В колоду». Или добавьте весь ряд / все слова символа одной кнопкой в баре.' },
      { icon: 'account-edit', title: 'Свои слова',
        text: 'Кнопки «Добавить в словарь» и «Мои слова» под поиском. Свои слова помечаются «моё» и участвуют в поиске.' },
      { icon: 'arrow-left', title: 'Навигация',
        text: 'Из символа — две кнопки: «К рядам» (все ряды) и «К ряду あ» (вернуться в выбор символов этого ряда).' },
    ],
  },
  decks: {
    title: 'Колоды',
    icon: 'cards',
    color: '#4caf50',
    intro: 'Колоды из слов словаря. Карточки возвращаются по SRS-алгоритму FSRS — именно тогда, когда вы почти забыли.',
    sections: [
      { icon: 'plus', title: 'Создать колоду',
        text: 'FAB «+» внизу справа. Дайте название, при желании описание.' },
      { icon: 'play', title: 'Повторить',
        text: 'Запускает SRS-сессию: сначала due-карточки, потом новые. После оценки SRS сам решит, когда показать в следующий раз.' },
      { icon: 'gesture', title: 'Тренировать сейчас',
        text: 'Режим без SRS: просто пройтись по всем карточкам без изменения прогресса. Полезно перед тестом.' },
      { icon: 'clipboard-check-outline', title: 'Тест (варианты)',
        text: 'До 20 вопросов, 4 варианта перевода на каждый. Нужно минимум 4 карточки с разными переводами.' },
      { icon: 'crown', title: 'Царь-колода',
        text: 'Виртуальная — объединяет все ваши колоды с дедупликацией. Повторение пишется в первую исходную карточку.' },
      { icon: 'pencil', title: 'Своя карточка',
        text: 'FAB «Карточка» внутри колоды — добавить карточку вручную (не из словаря). SRS-прогресс при редактировании сохраняется.' },
    ],
  },
  review: {
    title: 'Повторение',
    icon: 'repeat',
    color: '#6750A4',
    intro: 'Очередь due-карточек по всем колодам. Отдельно от экрана «Колоды» — здесь только сессия.',
    sections: [
      { icon: 'play-circle', title: 'Начать',
        text: 'Тапните на колоду в списке. Готова очередь: сначала due, потом новые (до 100 карточек за сессию).' },
      { icon: 'eye', title: 'Показать ответ',
        text: 'Тап на карточку или кнопка — 3D-переворот. На обороте: перевод, транскрипция (ромадзи + кириллица) и тон (H-L-L).' },
      { icon: 'check-circle', title: 'Оценка',
        text: '4 кнопки: Снова (1д), Трудно, Хорошо, Легко. Под каждой — превью следующего интервала. Влияют на SRS.' },
      { icon: 'undo', title: 'Отменить оценку',
        text: 'После каждой оценки 5 секунд доступна отмена в Snackbar снизу. Карточка вернётся в исходное SRS-состояние.' },
      { icon: 'volume-high', title: 'Озвучка',
        text: 'Кнопка «Озвучить» на лицевой стороне — прослушать чтение (первый вариант каны).' },
    ],
  },
  settings: {
    title: 'Настройки',
    icon: 'cog',
    color: '#9e9e9e',
    intro: 'Голос, тема, статистика. Иконка темы в Appbar — быстрый переключатель системная/светлая/тёмная.',
    sections: [
      { icon: 'account-voice', title: 'Голос озвучки',
        text: 'Несколько моделей VOICEVOX. Иконка play справа — послушать пример «こんにちは». Голос сохраняется и используется везде.' },
      { icon: 'palette', title: 'Тема оформления',
        text: 'Системная, светлая, тёмная. Тап по иконке в Appbar — циклическое переключение.' },
      { icon: 'heart', title: 'Поддержать разработчика',
        text: '«Сказать спасибо» открывает окно с реквизитами (номер карты) и инструкцией: скопируйте номер и переведите любую сумму через приложение банка. Кнопки «Отмена» и «Скопировать».' },
      { icon: 'chart-line', title: 'Статистика',
        text: 'Активность за год (heatmap), достижения, прогресс каны, SRS-сводка, тесты, письмо по символам. Открывается из настроек.' },
      { icon: 'trophy', title: 'Скрытая аналитика',
        text: 'Семь быстрых тапов по заголовку «Статистика» в Appbar — откроется диагностика (для разработчика).' },
    ],
  },
};

export default function HelpScreen() {
  const { tab } = useLocalSearchParams();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const key = typeof tab === 'string' && HELP_CONTENT[tab] ? tab : 'index';
  const content = HELP_CONTENT[key];

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => router.back()} />
        <Appbar.Content title={`Подсказка: ${content.title}`} />
      </Appbar.Header>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      >
        <View style={[styles.headerBox, { backgroundColor: content.color + '22' }]}>
          <MaterialCommunityIcons name={content.icon} size={56} color={content.color} />
          <Text variant="headlineSmall" style={{ marginTop: 12, textAlign: 'center' }}>
            {content.title}
          </Text>
          <Text
            variant="bodyMedium"
            style={{
              color: theme.colors.onSurfaceVariant,
              marginTop: 8,
              textAlign: 'center',
            }}
          >
            {content.intro}
          </Text>
        </View>

        {content.sections.map((s, i) => (
          <View
            key={i}
            style={[
              styles.section,
              {
                borderColor: theme.colors.outlineVariant,
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIcon, { backgroundColor: content.color + '22' }]}>
                <MaterialCommunityIcons name={s.icon} size={20} color={content.color} />
              </View>
              <Text variant="titleSmall" style={{ flex: 1, marginLeft: 10 }}>
                {s.title}
              </Text>
            </View>
            <Text
              variant="bodyMedium"
              style={{
                color: theme.colors.onSurfaceVariant,
                marginTop: 6,
                lineHeight: 20,
              }}
            >
              {s.text}
            </Text>
          </View>
        ))}

        <Divider style={{ marginVertical: 16 }} />

        <Button
          mode="outlined"
          icon="school-outline"
          onPress={() => router.push('/onboarding')}
          style={{ marginBottom: 8 }}
        >
          Полное знакомство с приложением
        </Button>
        <Button mode="text" onPress={() => router.back()}>
          Закрыть
        </Button>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16 },
  headerBox: {
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  section: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});