const NodePolyfillPlugin = require('node-polyfill-webpack-plugin');
const path = require('path');
const webpack = require('webpack');
const { readEmergencyFallbacks } = require('./scripts/emergency-image-fallbacks.cjs');

module.exports = {
  webpack: {
    entry: './src/index.js',
    plugins: [new NodePolyfillPlugin({ excludeAliases: ['console', 'crypto'] })],
    resolve: {
      extensions: ['.web.js', '.mjs', '.js', '.json', '.web.jsx', '.jsx']
    },
    configure: (webpackConfig, { env, paths }) => {
      const cryptoShim = path.resolve(__dirname, 'src/shims/webCryptoShim.js');
      webpackConfig.resolve = webpackConfig.resolve || {};
      webpackConfig.resolve.alias = {
        ...(webpackConfig.resolve.alias || {}),
        crypto: cryptoShim
      };
      webpackConfig.resolve.fallback = {
        ...(webpackConfig.resolve.fallback || {}),
        crypto: cryptoShim
      };
      // CRA's fallback emits .cjs imports as file URLs. The browser needs the
      // same CommonJS pictogram maps that the Node catalog and tests consume.
      const rules = webpackConfig.module.rules.find(rule =>
        Array.isArray(rule.oneOf)
      );
      if (!rules) {
        throw new Error('Missing CRA module rules for CommonJS sources');
      }
      rules.oneOf.unshift({
        test: /\.cjs$/,
        include: path.resolve(__dirname, 'src'),
        type: 'javascript/auto'
      });

      // The nine SOS cards must remain distinguishable if the asset request fails.
      // Compile the existing public files into the app, without maintaining a second drawing.
      webpackConfig.plugins.push(new webpack.DefinePlugin({
        __TYJ_EMERGENCY_FALLBACKS__: JSON.stringify(readEmergencyFallbacks(__dirname))
      }));

      if (env === 'production') {
        const html = webpackConfig.plugins.find(
          plugin => plugin?.constructor?.name === 'HtmlWebpackPlugin'
        );
        if (html?.constructor.getHooks) {
          // The four communication cards have inline styles. Let them paint
          // before the blocking app stylesheet, keeping normal CSS ordering
          // and deferred script execution for the application itself.
          const name = 'StartupCardsBeforeStylesheet';
          webpackConfig.plugins.push({
            apply(compiler) {
              compiler.hooks.compilation.tap(name, compilation => {
                html.constructor.getHooks(compilation).alterAssetTagGroups.tap(name, tags => {
                  const stylesheet = tag =>
                    tag.tagName === 'link' && tag.attributes?.rel === 'stylesheet';
                  tags.bodyTags.unshift(...tags.headTags.filter(stylesheet));
                  tags.headTags = tags.headTags.filter(tag => !stylesheet(tag));
                  return tags;
                });
              });
            }
          });
        }
      }
      if (process.env.TEST_TMP_ROOT) {
        for (const plugin of webpackConfig.plugins || []) {
          if (plugin?.constructor?.name === 'ESLintWebpackPlugin') {
            plugin.options.cacheLocation = path.join(
              process.env.TEST_TMP_ROOT,
              'eslintcache'
            );
          }
        }
        if (webpackConfig.cache && webpackConfig.cache.type === 'filesystem') {
          webpackConfig.cache.cacheDirectory = path.join(
            process.env.TEST_TMP_ROOT,
            'webpack'
          );
        }
      }
      const isCordovaDebug = process.argv.includes('--cordova-debug');
      const isWindows = process.platform === 'win32';
      if (isCordovaDebug) {
        webpackConfig.mode = 'development';
        webpackConfig.optimization = { minimize: false };
        console.log('Cordova debug mode enabled');
      }

      webpackConfig.ignoreWarnings = [
        function ignoreSourcemapsloaderWarnings(warning) {
          return (
            warning.module?.resource.includes('node_modules') &&
            warning.details?.includes('source-map-loader')
          );
        }
      ];

      if (env === 'production' && isWindows) {
        webpackConfig.plugins = (webpackConfig.plugins || []).filter(
          plugin => plugin?.constructor?.name !== 'ForkTsCheckerWebpackPlugin'
        );

        webpackConfig.optimization = webpackConfig.optimization || {};
        webpackConfig.optimization.minimizer = (
          webpackConfig.optimization.minimizer || []
        ).map(plugin => {
          const pluginName = plugin?.constructor?.name;

          if (
            pluginName === 'TerserPlugin' ||
            pluginName === 'CssMinimizerPlugin'
          ) {
            plugin.options = {
              ...(plugin.options || {}),
              parallel: false
            };
          }

          return plugin;
        });
      }

      return webpackConfig;
    }
  },
  babel: {
    plugins: ['babel-plugin-transform-import-meta']
  },
  jest: {
    configure: {
      setupFiles: ['<rootDir>/src/setupPolyfills.js']
    }
  }
};
