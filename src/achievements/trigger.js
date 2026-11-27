// src/achievements/trigger.js
// Простой эмиттер для события «пора проверить достижения».
// Не зависит от React и БД — только Set подписчиков.
// Позволяет stats/* дёргать проверку без циклических импортов.

const listeners = new Set();

export function subscribeTrigger(fn) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notifyTrigger() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {}
  }
}