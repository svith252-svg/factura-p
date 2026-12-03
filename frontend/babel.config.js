module.exports = function (api) {
  const esPruebas = api.env('test');
  api.cache.using(() => (esPruebas ? 'test' : 'app'));
  return {
    presets: [
      ['babel-preset-expo', esPruebas ? {} : { jsxImportSource: 'nativewind' }],
      ...(esPruebas ? [] : ['nativewind/babel']),
    ],
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
