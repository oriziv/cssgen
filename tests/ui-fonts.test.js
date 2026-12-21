const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const sass = require('sass');

test('UI styles use local font fallbacks instead of blocked remote fonts', () => {
  const { css } = sass.compile(path.resolve(__dirname, '../src/ui.scss'));

  assert.doesNotMatch(css, /https:\/\/rsms\.me\/inter\/font-files\//);
  assert.match(css, /font-family:\s*["']?Inter["']?,\s*sans-serif/);
});
