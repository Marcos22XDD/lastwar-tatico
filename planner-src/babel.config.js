module.exports = function (api) {
  api.cache(true);
  return {
    // SDK 58: o plugin 'expo-router/babel' foi removido do expo-router
    // (o babel-preset-expo já inclui o necessário). Mantê-lo quebra o
    // export/start com ERR_PACKAGE_PATH_NOT_EXPORTED.
    presets: ['babel-preset-expo'],
  };
};
