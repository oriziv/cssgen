// @ts-check

const fs = require('fs');
const path = require('path');

class InlineUiHtmlPlugin {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap('InlineUiHtmlPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: 'InlineUiHtmlPlugin',
          stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE,
        },
        () => {
          const uiAsset = compilation.getAsset('ui.js');
          if (!uiAsset) {
            throw new Error('Webpack did not emit the UI JavaScript asset.');
          }

          const template = fs.readFileSync(path.resolve(__dirname, 'src/ui.html'), 'utf8');
          if (!template.includes('</body>')) {
            throw new Error('The UI template must include a closing body tag.');
          }

          const script = uiAsset.source.source();
          const html = template.replace('</body>', () => `<script>${script}</script>\n</body>`);
          compilation.emitAsset('ui.html', new compiler.webpack.sources.RawSource(html));
          compilation.deleteAsset('ui.js');
        },
      );
    });
  }
}

module.exports = (env, argv) => ({
  mode: argv.mode === 'production' ? 'production' : 'development',

  // This is necessary because Figma's 'eval' works differently than normal eval
  devtool: argv.mode === 'production' ? false : 'inline-source-map',

  entry: {
    ui: './src/ui.tsx', // The entry point for your UI code
    plugin: './src/plugin.ts', // The entry point for your plugin code
  },

  module: {
    rules: [
      // Converts TypeScript code to JavaScript
      { test: /\.tsx?$/, loader: 'ts-loader', exclude: /node_modules/ },
      {
        test: /\.(css|scss)$/,
        use: [
          { loader: 'style-loader' },
          {
            loader: 'css-loader',
            options: {
              modules: {
                localIdentName: '[name][local]',
                exportLocalsConvention: 'camelCase',
                namedExport: false,
              },
              sourceMap: true,
            },
          },
          {
            loader: 'sass-loader',
            options: {
              sassOptions: {
                style: argv.mode === 'production' ? 'compressed' : 'expanded',
              },
            },
          },
        ],
      },
      // Allows you to use "<%= require('./file.svg') %>" in your HTML code to get a data URI
      { test: /\.(png|jpg|gif|webp|svg)$/, loader: 'url-loader' },
    ],
  },

  // Webpack tries these extensions for you if you omit the extension like "import './file'"
  resolve: { extensions: ['.tsx', '.ts', '.jsx', '.js'] },

  output: {
    filename: '[name].js',
    path: path.resolve(__dirname, 'dist'), // Compile into a folder called "dist"
  },

  // Webpack's current production minifier prevents the React UI from rendering.
  optimization: { minimize: false },

  performance: {
    maxAssetSize: 512 * 1024,
    maxEntrypointSize: 512 * 1024,
  },

  plugins: [new InlineUiHtmlPlugin()],
});
