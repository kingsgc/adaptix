module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      [
        'module-resolver',
        {
          root: ['.'],
          alias: {
            '@': '.',
          },
        },
      ],
      // react-native-reanimated/plugin removed - causes @babel/generator version
      // mismatch crash in Expo Go. Add back only when using a custom dev client.
    ],
  };
};
