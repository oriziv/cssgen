const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const webpack = require('webpack');

test('JSON generation exports variables even when there are no styles', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cssgen-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = require('../webpack.config')({}, { mode: 'production' });
  config.entry = { plugin: config.entry.plugin };
  config.output.path = directory;
  config.plugins = [];
  await new Promise((resolve, reject) => webpack(config, (error, stats) => {
    if (error || stats.hasErrors()) {
      reject(error || new Error(stats.toString({ all: false, errors: true })));
    } else {
      resolve();
    }
  }));

  const messages = [];
  const callbacks = [];
  const variable = {
    id: 'v1', name: 'spacing/small', description: '', resolvedType: 'FLOAT',
    scopes: ['GAP'], codeSyntax: {}, valuesByMode: { mode1: 8 },
  };
  const figma = {
    showUI() {},
    ui: { postMessage: message => messages.push(message) },
    getLocalPaintStylesAsync: async () => [],
    getLocalEffectStylesAsync: async () => [],
    getLocalTextStylesAsync: async () => [],
    variables: {
      getLocalVariableCollectionsAsync: async () => [{
        id: 'collection1', name: 'Spacing', defaultModeId: 'mode1',
        modes: [{ modeId: 'mode1', name: 'Default' }],
        isExtension: false, variableIds: ['v1'],
      }],
      getVariableByIdAsync: async () => variable,
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(directory, 'plugin.js'), 'utf8'), {
    figma, __html__: '', setTimeout: callback => callbacks.push(callback),
  });
  figma.ui.onmessage({ command: 'GENERATE_CODE', format: 'JSON' });
  await callbacks.shift()();
  assert.equal(messages[1].count, 1);
  assert.equal(JSON.parse(messages[1].code).figmaVariableCollections[0].variables[0].valuesByMode.mode1, 8);
});
