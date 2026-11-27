const { getDefaultConfig } = require('expo/metro-config');
const path = require('path'); // <-- Эта строка была пропущена

const config = getDefaultConfig(__dirname);

// Ваши расширения для ассетов
config.resolver.assetExts = [
  ...config.resolver.assetExts,
  'onnx', 'bin', 'dic', 'def', 'vvm', 'sqlite',
];

// 1. Добавляем локальные пакеты в список отслеживаемых папок Metro
config.watchFolders = [
  ...config.watchFolders,
  path.resolve(__dirname, 'rustore-update'),
  path.resolve(__dirname, 'rustore-review'),
];

// 2. Принудительно указываем Metro использовать react и react-native из корневой папки проекта.
// Это критически важно: предотвращает загрузку дублирующихся копий из node_modules локальных пакетов,
// что и вызывало ошибку "PlatformConstants could not be found".
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  'react': path.resolve(__dirname, 'node_modules/react'),
  'react-native': path.resolve(__dirname, 'node_modules/react-native'),
};

module.exports = config;