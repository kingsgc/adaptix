// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Ensure we're using the correct resolver for ES modules if needed
config.resolver.sourceExts = [...(config.resolver.sourceExts || []), 'mjs', 'cjs'];

// Stub out native-only packages that crash Metro in Expo Go.
// These modules are no-ops at runtime anyway (isAdMobSupported = false in Expo Go).
const NATIVE_STUBS = [
  'react-native-google-mobile-ads',
];

const originalResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (NATIVE_STUBS.includes(moduleName)) {
    return {
      filePath: path.resolve(__dirname, 'lib/nativeStub.js'),
      type: 'sourceFile',
    };
  }
  if (originalResolveRequest) {
    return originalResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
