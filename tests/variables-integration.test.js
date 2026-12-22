const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const webpack = require('webpack');
const sass = require('sass');

test('exports variables and grids, and filters styles by page or selection', async t => {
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
    root: { documentColorProfile: 'DISPLAY_P3' },
    ui: { postMessage: message => messages.push(message) },
    getLocalPaintStylesAsync: async () => [],
    getLocalEffectStylesAsync: async () => [],
    getLocalTextStylesAsync: async () => [],
    getLocalGridStylesAsync: async () => [],
    getLocalCustomAnimationStylesAsync: async () => [],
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

  const text = {
    fillStyleId: Symbol('mixed'), textStyleId: Symbol('mixed'),
    getStyledTextSegments: () => [{ fillStyleId: 'color-used', textStyleId: 'text-used' }],
  };
  const frame = { gridStyleId: 'grid1', children: [text] };
  figma.currentPage = { loadAsync: async () => {}, children: [frame], selection: [text] };
  figma.getLocalPaintStylesAsync = async () => [
    { id: 'color-used', name: 'Used', paints: [{ visible: true, type: 'SOLID', color: { r: 1, g: 0, b: 0 } }] },
    { id: 'color-unused', name: 'Unused', paints: [{ visible: true, type: 'SOLID', color: { r: 0, g: 0, b: 1 } }] },
  ];
  figma.getLocalTextStylesAsync = async () => [
    { id: 'text-used', name: 'Body', fontSize: 16 },
    { id: 'text-unused', name: 'Unused', fontSize: 24 },
  ];
  const options = { command: 'GENERATE_CODE', format: 'CSS', nameFormat: 'kebab-case', usePrefix: true };
  figma.ui.onmessage({ ...options, scope: 'Styles used on current page' });
  await callbacks.shift()();
  const pageCss = messages[7].code;
  assert.match(pageCss, /color-used/);
  assert.doesNotMatch(pageCss, /color-unused/);
  assert.match(pageCss, /text-style-body/);
  assert.doesNotMatch(pageCss, /text-style-unused/);
  assert.match(pageCss, /grid-style-desktop-1/);

  figma.ui.onmessage({ ...options, scope: 'Styles used in selection' });
  await callbacks.shift()();
  const selectionCss = messages[9].code;
  assert.match(selectionCss, /color-used/);
  assert.match(selectionCss, /text-style-body/);
  assert.doesNotMatch(selectionCss, /grid-style-desktop-1/);

  figma.currentPage.selection = [];
  figma.ui.onmessage({ ...options, scope: 'Styles used in selection' });
  await callbacks.shift()();
  assert.equal(messages[11].command, 'ERROR');
  assert.match(messages[11].error, /Select at least one layer/);

  const variables = [
    { ...variable, id: 'v1', name: 'spacing/small', valuesByMode: { mode1: 8, mode2: 12 } },
    { ...variable, id: 'v2', name: 'brand', resolvedType: 'COLOR',
      valuesByMode: { mode1: { r: 0.1, g: 0.2, b: 0.3, a: 0.4 } } },
    { ...variable, id: 'v3', name: 'primary', resolvedType: 'COLOR',
      valuesByMode: { mode1: { type: 'VARIABLE_ALIAS', id: 'v2' } } },
    { ...variable, id: 'v4', name: 'enabled', resolvedType: 'BOOLEAN', valuesByMode: { mode1: true } },
    { ...variable, id: 'v5', name: 'missing', valuesByMode: { mode1: { type: 'VARIABLE_ALIAS', id: 'remote' } } },
    { ...variable, id: 'v6', name: 'cycle', valuesByMode: { mode1: { type: 'VARIABLE_ALIAS', id: 'v6' } } },
  ];
  figma.variables.getLocalVariableCollectionsAsync = async () => [{
    id: 'collection1', name: 'Tokens', defaultModeId: 'mode1',
    modes: [{ modeId: 'mode1', name: 'Light' }, { modeId: 'mode2', name: 'Dark' }],
    isExtension: false, variableIds: variables.map(item => item.id),
  }];
  figma.variables.getVariableByIdAsync = async id => variables.find(item => item.id === id);
  figma.ui.onmessage({ command: 'GENERATE_CODE', format: 'DTCG JSON' });
  await callbacks.shift()();
  const dtcg = JSON.parse(messages[13].code);
  assert.equal(messages[13].count, 3);
  assert.equal(dtcg.tokens['spacing-small'].$type, 'number');
  assert.equal(dtcg.tokens['spacing-small'].$value, 8);
  assert.equal(dtcg.tokens['spacing-small'].$extensions['com.github.oriziv.cssgen'].valuesByMode.mode2, 12);
  assert.deepEqual(dtcg.tokens.brand.$value, { colorSpace: 'display-p3', components: [0.1, 0.2, 0.3], alpha: 0.4 });
  assert.equal(dtcg.tokens.primary.$value, '{tokens.brand}');
  assert.equal(messages[13].warnings.length, 3);
  assert.match(messages[13].warnings.join('\n'), /unsupported DTCG type BOOLEAN/);
  assert.match(messages[13].warnings.join('\n'), /unresolved, cyclic, or incompatible alias/);

  variables.push({ ...variable, id: 'v7', name: 'spacing-small', valuesByMode: { mode1: 4 } });
  figma.ui.onmessage({ command: 'GENERATE_CODE', format: 'DTCG JSON' });
  await callbacks.shift()();
  assert.equal(messages[15].command, 'ERROR');
  assert.match(messages[15].error, /collides after formatting/);

  figma.getLocalPaintStylesAsync = async () => [
    { id: 'gradient', name: 'Brand/Blue', paints: [
      { type: 'SOLID', color: { r: 0, g: 0, b: 0 } },
      { type: 'GRADIENT_LINEAR', opacity: 0.5, gradientStops: [
        { position: 0, color: { r: 0.2, g: 0.1, b: 0, a: 0.25 } },
        { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
      ] },
    ] },
    { id: 'duplicate', name: 'Brand Blue', paints: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0 } }] },
    { id: 'image', name: 'Photo', paints: [{ type: 'IMAGE' }] },
  ];
  figma.getLocalEffectStylesAsync = async () => [{ id: 'effect', name: 'Noise', effects: [{ type: 'NOISE', visible: true }] }];
  figma.ui.onmessage({ ...options, colorMode: 'RGBA' });
  await callbacks.shift()();
  assert.match(messages[17].code, /rgba\(51,26,0,0\.125\)/);
  const warnings = messages[17].warnings.join('\n');
  assert.match(warnings, /multiple visible paints/);
  assert.match(warnings, /Gradient .* approximate/);
  assert.match(warnings, /produce the same color name/);
  assert.match(warnings, /IMAGE paint and is omitted/);
  assert.match(warnings, /unsupported NOISE/);

  figma.ui.onmessage({ ...options, format: 'JSON', colorMode: 'HEX' });
  await callbacks.shift()();
  assert.match(messages[19].warnings.join('\n'), /loses transparency/);
  assert.match(messages[19].warnings.join('\n'), /unavailable variable IDs: remote/);

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64');
  let reads = 0;
  figma.getLocalPaintStylesAsync = async () => [
    { id: 'image1', name: 'Photo', paints: [{ type: 'IMAGE', imageHash: 'asset' }] },
    { id: 'image2', name: 'Photo 2', paints: [{ type: 'IMAGE', imageHash: 'asset' }] },
  ];
  figma.getImageByHash = hash => hash === 'asset' ? {
    getBytesAsync: async () => { reads++; return png; },
  } : null;
  figma.base64Encode = bytes => Buffer.from(bytes).toString('base64');
  figma.getLocalEffectStylesAsync = async () => [];
  figma.ui.onmessage({ ...options, embedImages: true });
  await callbacks.shift()();
  assert.match(messages[21].code, new RegExp(`url\\("data:image/png;base64,${png.toString('base64').replace(/[+]/g, '\\+')}\"\\)`));
  assert.equal(reads, 1);
  assert.match(messages[21].warnings.join('\n'), /crop, scale, filters, opacity, and blending are not reproduced/);

  figma.getImageByHash = () => null;
  figma.ui.onmessage({ ...options, embedImages: true });
  await callbacks.shift()();
  assert.equal(messages[23].command, 'ERROR');
  assert.match(messages[23].error, /could not be loaded/);

  const gridLayout = {
    id: '2:2', name: 'Grid', layoutMode: 'GRID', children: [],
    gridRowSizes: [{ type: 'HUG' }], gridColumnSizes: [{ type: 'FIXED', value: 80 }, { type: 'FLEX', value: 1 }],
    gridRowGap: 6, gridColumnGap: 12, gridAutoTracks: 'ROWS', gridItemsPositioning: 'MANUAL',
  };
  const flexLayout = {
    id: '1:1', name: 'Card', layoutMode: 'HORIZONTAL', children: [gridLayout],
    paddingTop: 1, paddingRight: 2, paddingBottom: 3, paddingLeft: 4,
    itemSpacing: -8, counterAxisSpacing: 6, layoutWrap: 'WRAP',
    primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER',
    counterAxisAlignContent: 'SPACE_BETWEEN', primaryAxisSizingMode: 'FIXED',
    counterAxisSizingMode: 'AUTO', itemReverseZIndex: true, strokesIncludedInLayout: true,
  };
  figma.currentPage.selection = [flexLayout, gridLayout];
  figma.getLocalPaintStylesAsync = async () => [];
  figma.getLocalTextStylesAsync = async () => [];
  figma.getLocalGridStylesAsync = async () => [];
  figma.variables.getLocalVariableCollectionsAsync = async () => [];
  figma.ui.onmessage({ ...options, includeLayouts: true });
  await callbacks.shift()();
  const layoutCss = messages[25].code;
  assert.equal(messages[25].count, 2);
  assert.match(layoutCss, /\.layout-style-card-1-1/);
  assert.match(layoutCss, /justify-content: space-between;/);
  assert.match(layoutCss, /padding: 1px 2px 3px 4px;/);
  assert.doesNotMatch(layoutCss, /column-gap: -8px/);
  assert.match(layoutCss, /grid-template-columns: 80px 1fr;/);
  assert.match(layoutCss, /grid-template-rows: fit-content\(100%\);/);
  assert.match(messages[25].warnings.join('\n'), /negative spacing/);
  assert.match(messages[25].warnings.join('\n'), /manual placement/);

  figma.ui.onmessage({ ...options, format: 'JSON', includeLayouts: true });
  await callbacks.shift()();
  const layouts = JSON.parse(messages[27].code).autoLayouts;
  assert.equal(layouts.length, 2);
  assert.equal(layouts.find(layout => layout.name === 'Card').itemSpacing, -8);
  assert.equal(layouts.find(layout => layout.name === 'Grid').gridColumnSizes[1].type, 'FLEX');

  figma.currentPage.selection = [];
  figma.ui.onmessage({ ...options, includeLayouts: true });
  await callbacks.shift()();
  assert.equal(messages[29].command, 'ERROR');
  assert.match(messages[29].error, /Select at least one layer to export layouts/);

  figma.currentPage.selection = [flexLayout];
  for (const [format, syntax] of [['SCSS', 'scss'], ['SASS', 'indented']]) {
    figma.ui.onmessage({ ...options, format, includeLayouts: true });
    await callbacks.shift()();
    assert.doesNotThrow(() => sass.compileString(messages.at(-1).code, { syntax }));
  }

  const cssVariables = [
    { ...variable, id: 'color', name: 'brand', resolvedType: 'COLOR',
      valuesByMode: { light: { r: 0.1, g: 0.2, b: 0.3, a: 0.4 }, dark: { r: 0.7, g: 0.8, b: 0.9, a: 1 } } },
    { ...variable, id: 'semantic', name: 'primary', resolvedType: 'COLOR',
      valuesByMode: { default: { type: 'VARIABLE_ALIAS', id: 'color' } } },
    { ...variable, id: 'string', name: 'font', resolvedType: 'STRING',
      valuesByMode: { default: 'Example "Font"\nNext' } },
    { ...variable, id: 'number', name: 'spacing', resolvedType: 'FLOAT', valuesByMode: { default: 8 } },
    { ...variable, id: 'missing', name: 'missing', resolvedType: 'FLOAT',
      valuesByMode: { default: { type: 'VARIABLE_ALIAS', id: 'remote' } } },
  ];
  figma.variables.getLocalVariableCollectionsAsync = async () => [
    { id: 'palette', name: 'Palette', defaultModeId: 'light', isExtension: false,
      modes: [{ modeId: 'light', name: 'Light' }, { modeId: 'dark', name: 'Dark' }], variableIds: ['color'] },
    { id: 'semantic-collection', name: 'Semantic', defaultModeId: 'default', isExtension: false,
      modes: [{ modeId: 'default', name: 'Default' }], variableIds: ['semantic', 'string', 'number', 'missing'] },
  ];
  figma.variables.getVariableByIdAsync = async id => cssVariables.find(item => item.id === id);
  figma.ui.onmessage({ ...options, includeVariables: true });
  await callbacks.shift()();
  const cssTokens = messages.at(-1);
  assert.equal(cssTokens.count, 4);
  assert.match(cssTokens.code, /--figma-palette-brand: color\(display-p3 0\.1 0\.2 0\.3 \/ 0\.4\);/);
  assert.match(cssTokens.code, /:root\[data-figma-palette-mode="dark"\]/);
  assert.match(cssTokens.code, /--figma-semantic-primary: var\(--figma-palette-brand\);/);
  assert.match(cssTokens.code, /--figma-semantic-font: "Example \\"Font\\"\\a Next";/);
  assert.match(cssTokens.warnings.join('\n'), /unresolved, cyclic, or incompatible alias/);

  for (const [format, syntax] of [['SCSS', 'scss'], ['SASS', 'indented']]) {
    figma.ui.onmessage({ ...options, format, includeVariables: true });
    await callbacks.shift()();
    const compiled = sass.compileString(messages.at(-1).code, { syntax }).css;
    assert.match(compiled, /--figma-semantic-primary: var\(--figma-palette-brand\);/);
  }

  figma.variables.getLocalVariableCollectionsAsync = async () => [];
  figma.getLocalPaintStylesAsync = async () => [{
    id: 'paint-source', name: 'Image', type: 'PAINT',
    paints: [{ type: 'IMAGE', imageHash: 'hash', scaleMode: 'CROP', opacity: 0.4 }],
  }];
  figma.getLocalTextStylesAsync = async () => [{
    id: 'text-source', name: 'Body', type: 'TEXT', fontSize: 16,
    fontName: { family: 'Example', style: 'Regular', variationSettings: { wght: 500 } },
    paragraphSpacing: 12, boundVariables: { fontSize: { type: 'VARIABLE_ALIAS', id: 'size' } },
  }];
  figma.getLocalEffectStylesAsync = async () => [{
    id: 'effect-source', name: 'Texture', type: 'EFFECT',
    effects: [{ type: 'NOISE', visible: true, density: 0.5 }],
  }];
  figma.getLocalCustomAnimationStylesAsync = async () => [{
    id: 'anim-source', name: 'Motion', type: 'CUSTOM_ANIMATION',
    animationEntries: [{ id: 'entry', styleId: 'opacity', type: 'FIGMA', name: 'Fade', duration: 0.3, props: { from: 0 } }],
  }];
  figma.ui.onmessage({ ...options, format: 'JSON' });
  await callbacks.shift()();
  const sourceResult = messages.at(-1);
  const source = JSON.parse(sourceResult.code).figmaStyles;
  assert.equal(sourceResult.count, 4);
  assert.equal(source.paints[0].paints[0].scaleMode, 'CROP');
  assert.equal(source.texts[0].paragraphSpacing, 12);
  assert.equal(source.texts[0].boundVariables.fontSize.id, 'size');
  assert.equal(source.effects[0].effects[0].type, 'NOISE');
  assert.equal(source.animations[0].animationEntries[0].duration, 0.3);
});
