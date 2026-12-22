const assert = require('node:assert/strict');
const test = require('node:test');

const { exportVariableCollections } = require('../src/variables.ts');

test('exports collection modes, aliases, metadata, and extension overrides', async t => {
  const variable = {
    id: 'v1',
    name: 'color/primary',
    description: 'Primary color',
    resolvedType: 'COLOR',
    scopes: ['ALL_FILLS'],
    codeSyntax: { WEB: '--primary' },
    valuesByMode: {
      light: { r: 1, g: 0, b: 0, a: 1 },
      dark: { type: 'VARIABLE_ALIAS', id: 'library-v1' },
    },
    valuesByModeForCollectionAsync: async () => ({
      extended: { r: 0, g: 0, b: 1, a: 1 },
    }),
  };
  const collections = [
    { id: 'c1', name: 'Colors', defaultModeId: 'light', modes: [
      { modeId: 'light', name: 'Light' }, { modeId: 'dark', name: 'Dark' },
    ], isExtension: false, variableIds: ['v1'] },
    { id: 'c2', name: 'Extended', defaultModeId: 'extended', modes: [
      { modeId: 'extended', name: 'Extended' },
    ], isExtension: true, variableIds: ['v1'] },
  ];
  global.figma = { variables: {
    getLocalVariableCollectionsAsync: async () => collections,
    getVariableByIdAsync: async () => variable,
  } };
  t.after(() => delete global.figma);

  const result = await exportVariableCollections();
  assert.deepEqual(result[0].modes, collections[0].modes);
  assert.deepEqual(result[0].variables[0], {
    id: 'v1', name: 'color/primary', description: 'Primary color',
    resolvedType: 'COLOR', scopes: ['ALL_FILLS'], codeSyntax: { WEB: '--primary' },
    valuesByMode: variable.valuesByMode,
  });
  assert.deepEqual(result[1].variables[0].valuesByMode, {
    extended: { r: 0, g: 0, b: 1, a: 1 },
  });
});

test('reports variables that cannot be loaded instead of silently omitting them', async t => {
  global.figma = { variables: {
    getLocalVariableCollectionsAsync: async () => [{
      id: 'c1', name: 'Colors', variableIds: ['missing'], isExtension: false,
    }],
    getVariableByIdAsync: async () => null,
  } };
  t.after(() => delete global.figma);
  await assert.rejects(exportVariableCollections(), /Variable missing in collection "Colors"/);
});
