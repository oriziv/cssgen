const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const webpack = require('webpack');

test('JSON generation exports variables and grid styles; CSS grids are explicit approximations', async t => {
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
    getLocalGridStylesAsync: async () => [],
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

  figma.getLocalGridStylesAsync = async () => [{
    id: 'grid1', name: 'Desktop', description: 'Layout guides',
    layoutGrids: [
      { pattern: 'COLUMNS', alignment: 'STRETCH', count: 12, gutterSize: 24, offset: 32, visible: true },
      { pattern: 'ROWS', alignment: 'CENTER', count: Infinity, gutterSize: 8, sectionSize: 48, visible: true },
      { pattern: 'GRID', sectionSize: 8, visible: true },
      { pattern: 'ROWS', alignment: 'STRETCH', count: Infinity, gutterSize: 0, visible: true },
    ],
  }];
  figma.ui.onmessage({ command: 'GENERATE_CODE', format: 'JSON' });
  await callbacks.shift()();
  const json = JSON.parse(messages[3].code);
  assert.equal(messages[3].count, 2);
  assert.equal(json.gridStyles[0].layoutGrids[1].count, 'AUTO');
  assert.equal(json.gridStyles[0].layoutGrids[2].sectionSize, 8);

  figma.ui.onmessage({ command: 'GENERATE_CODE', format: 'CSS', nameFormat: 'kebab-case', usePrefix: true });
  await callbacks.shift()();
  const css = messages[5].code;
  assert.match(css, /\.grid-style-desktop-1/);
  assert.match(css, /grid-template-columns: repeat\(12, minmax\(0, 1fr\)\);/);
  assert.match(css, /padding-left: 32px;/);
  assert.match(css, /padding-right: 32px;/);
  assert.match(css, /grid-template-rows: repeat\(auto-fill, 48px\);/);
  assert.match(css, /square overlay has no direct CSS grid equivalent/);
  assert.match(css, /automatic stretched tracks require a minimum size/);
});
