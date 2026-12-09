const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const workspaceRoot = path.resolve(__dirname, '../..');

const config = getDefaultConfig(__dirname);

// Single install + live reload for the shared packages at the repo root.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
config.resolver.disableHierarchicalLookup = false;

// Bun's isolated store keeps several physical copies of the same package
// (one per dependent). Packages that carry React context or singletons
// must resolve to ONE copy or hooks see a different context than providers
// rendered ("No QueryClient set"). Pin them to the mobile app's install;
// app-frontend declares the same versions, so this is pure dedupe.
config.resolver.extraNodeModules = {
  '@tanstack/react-query': path.resolve(__dirname, 'node_modules/@tanstack/react-query'),
  react: path.resolve(__dirname, 'node_modules/react'),
  'react-native-css-interop': path.resolve(
    __dirname,
    'node_modules/react-native-css-interop',
  ),
};

module.exports = withNativeWind(config, { input: './global.css' });
