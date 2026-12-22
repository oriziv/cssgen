import { COLOR_MODE, OUTPUT_FORMAT } from './constants';
import { IMessageFormat } from './interfaces';
import { Utilities } from './utilities';
import { ExportedVariableCollection } from './variables';

export function collectStyleWarnings(
  options: IMessageFormat,
  paints: PaintStyle[],
  texts: TextStyle[],
  effects: EffectStyle[],
  grids: GridStyle[]
): string[] {
  const warnings: string[] = [];
  const seen = new Map<string, string>();
  const json = options.format === OUTPUT_FORMAT.JSON;
  const alphaLost = options.colorMode === COLOR_MODE.RGB
    || options.colorMode === COLOR_MODE.HEX || options.colorMode === COLOR_MODE.HSL;
  const checkName = (namespace: string, name: string, original: string) => {
    const key = `${namespace}:${name}`;
    if (!name) {
      warnings.push(`Style "${original}" produces an empty output name.`);
    } else if (seen.has(key)) {
      warnings.push(`Styles "${seen.get(key)}" and "${original}" produce the same ${namespace} name "${name}".`);
    } else {
      seen.set(key, original);
    }
  };

  for (const style of paints) {
    const prefix = options.usePrefix ? 'color-' : '';
    checkName('color', Utilities.formatVariable(prefix + style.name, options.nameFormat), style.name);
    const visible = style.paints.filter(paint => paint.visible !== false);
    if (!visible.length) {
      warnings.push(`Paint style "${style.name}" has no visible paints and is omitted.`);
      continue;
    }
    if (visible.length > 1) {
      warnings.push(`Paint style "${style.name}" has multiple visible paints; only the top paint is converted.`);
    }
    const paint = visible[visible.length - 1];
    if (paint.type === 'IMAGE') {
      if (options.embedImages) {
        warnings.push(`Image style "${style.name}" exports only its asset; crop, scale, filters, opacity, and blending are not reproduced.`);
      } else {
        warnings.push(`Paint style "${style.name}" uses IMAGE paint and is omitted from converted output; enable Embed image fills to include its asset.`);
      }
      continue;
    }
    if (paint.type !== 'SOLID' && paint.type !== 'GRADIENT_LINEAR'
      && paint.type !== 'GRADIENT_RADIAL' && paint.type !== 'GRADIENT_ANGULAR') {
      warnings.push(`Paint style "${style.name}" uses unsupported ${paint.type} paint and is omitted from converted output.`);
      continue;
    }
    if (paint.type !== 'SOLID') {
      warnings.push(`Gradient "${style.name}" is approximate: its Figma transform is not exported.`);
    }
    const transparent = (paint.opacity !== undefined && paint.opacity < 1)
      || (paint.type !== 'SOLID' && paint.gradientStops.some(stop => stop.color.a < 1));
    if (alphaLost && transparent) {
      warnings.push(`Paint style "${style.name}" loses transparency in the selected color mode.`);
    }
  }

  for (const [kind, styles] of [['text', texts], ['effect', effects]] as const) {
    for (const style of styles) {
      const base = Utilities.formatVariable(style.name, options.nameFormat).replace(/^\$|\@/g, '');
      const name = json ? base : Utilities.formatVariable(`${options.usePrefix ? `${kind}-style-` : ''}${base}`, options.nameFormat);
      checkName(json ? kind : 'mixin/class', name, style.name);
    }
  }
  for (const style of effects) {
    for (const effect of style.effects.filter(effect => effect.visible)) {
      if (!['DROP_SHADOW', 'INNER_SHADOW', 'BACKGROUND_BLUR', 'LAYER_BLUR'].includes(effect.type)) {
        warnings.push(`Effect style "${style.name}" contains unsupported ${effect.type}.`);
      } else if (alphaLost && (effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW') && effect.color.a < 1) {
        warnings.push(`Effect style "${style.name}" loses shadow transparency in the selected color mode.`);
      }
    }
  }
  if (!json) {
    for (const style of grids) {
      style.layoutGrids.forEach((grid, index) => {
        if (grid.visible === false || grid.pattern === 'GRID'
          || (grid.count === Infinity && grid.alignment === 'STRETCH')) {
          warnings.push(`Grid style "${style.name}" overlay ${index + 1} cannot be directly converted; see output comments.`);
        }
      });
    }
  }
  return warnings;
}

export function collectVariableWarnings(collections: ExportedVariableCollection[]): string[] {
  const ids = new Set(collections.flatMap(collection => collection.variables.map(variable => variable.id)));
  const warnings: string[] = [];
  for (const collection of collections) {
    for (const variable of collection.variables) {
      const missing = new Set<string>();
      const inspect = (value: unknown) => {
        if (!value || typeof value !== 'object') return;
        if ('type' in value && value.type === 'VARIABLE_ALIAS' && 'id' in value && typeof value.id === 'string') {
          if (!ids.has(value.id)) missing.add(value.id);
          return;
        }
        for (const nested of Object.values(value)) inspect(nested);
      };
      inspect(variable.valuesByMode);
      if (missing.size) {
        warnings.push(`Variable "${collection.name}/${variable.name}" references unavailable variable IDs: ${Array.from(missing).join(', ')}.`);
      }
    }
  }
  return warnings;
}
