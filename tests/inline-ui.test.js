const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const webpack = require('webpack');
const config = require('../webpack.config');

test('inline UI preserves JavaScript replacement patterns', () => {
  const script = `const patterns = ["$&", "$'", "$\`", "$$"];`;
  let processAssets;
  let emittedHtml;
  const compilation = {
    hooks: {
      processAssets: {
        tap: (_options, callback) => {
          processAssets = callback;
        },
      },
    },
    getAsset: () => ({ source: new webpack.sources.RawSource(script) }),
    emitAsset: (_name, source) => {
      emittedHtml = source.source();
    },
    deleteAsset: () => {},
  };
  const compiler = {
    webpack,
    hooks: {
      thisCompilation: {
        tap: (_name, callback) => callback(compilation),
      },
    },
  };

  config({}, { mode: 'production' }).plugins[0].apply(compiler);
  processAssets();

  const template = fs.readFileSync(path.resolve(__dirname, '../src/ui.html'), 'utf8');
  assert.equal(emittedHtml, template.replace('</body>', () => `<script>${script}</script>\n</body>`));
});
