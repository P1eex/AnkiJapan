// src/rustore/review.js
import { RustoreReviewClient } from 'react-native-rustore-review';
import AsyncStorage from '@react-native-async-storage/async-storage';

const REVIEW_PROMPT_KEY = '@ankijapan/review_prompted_v1';
const MIN_DAYS_BETWEEN_PROMPTS = 30;

/**
 * Показывает форму оценки, если пользователь ещё не оценивал приложение
 * и с последнего показа прошло достаточно времени.
 */
export async function maybeRequestReview() {
  try {
    const last = await AsyncStorage.getItem(REVIEW_PROMPT_KEY);
    if (last) {
      const days = (Date.now() - Number(last)) / (1000 * 60 * 60 * 24);
      if (days < MIN_DAYS_BETWEEN_PROMPTS) return false;
    }

    const isRequested = await RustoreReviewClient.requestReviewFlow();
    if (isRequested) {
      await RustoreReviewClient.launchReviewFlow();
      await AsyncStorage.setItem(REVIEW_PROMPT_KEY, String(Date.now()));
      return true;
    }
    return false;
  } catch (e) {
    // Типичные ошибки: RuStoreNotInstalled, RuStoreOutdated,
    // RuStoreRequestLimitReached, RuStoreReviewExists — все безопасно игнорировать.
    console.log('[rustore] review flow:', String(e?.message || e));
    return false;
  }
}