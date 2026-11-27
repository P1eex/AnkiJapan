// src/rustore/update.js
import {
  RustoreUpdateClient,
  UpdateAvailability,
  InstallStatus,
  eventEmitter,
  Events,
} from 'react-native-rustore-update-sdk';

/**
 * Проверяет наличие обновления.
 * Возвращает appUpdateInfo или null, если обновление не требуется / произошла ошибка.
 */
export async function checkForUpdate() {
  try {
    const info = await RustoreUpdateClient.getAppUpdateInfo();
    if (info.updateAvailability === UpdateAvailability.UPDATE_AVAILABLE) {
      return info;
    }
    return null;
  } catch (e) {
    console.warn('[rustore] getAppUpdateInfo failed:', String(e?.message || e));
    return null;
  }
}

/**
 * Запускает скачивание обновления и показывает системный диалог установки.
 * Возвращает true, если обновление было инициировано.
 */
export async function downloadAndInstallUpdate(appUpdateInfo, onProgress) {
  if (!appUpdateInfo) return false;
  try {
    const listener = eventEmitter.addListener(
      Events.INSTALL_STATE_UPDATE,
      (state) => {
        switch (state.installStatus) {
          case InstallStatus.DOWNLOADING:
            onProgress?.(state);
            break;
          case InstallStatus.DOWNLOADED:
            listener.remove();
            // Обновление скачано — можно показать кнопку «Установить» или
            // сразу вызвать completeUpdate, если хотите принудительно.
            RustoreUpdateClient.completeUpdate();
            break;
          case InstallStatus.FAILED:
            listener.remove();
            console.warn('[rustore] update failed:', state);
            break;
          default:
            break;
        }
      }
    );

    await RustoreUpdateClient.startUpdate(appUpdateInfo);
    return true;
  } catch (e) {
    console.warn('[rustore] startUpdate failed:', String(e?.message || e));
    return false;
  }
}