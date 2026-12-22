import { NAME_FORMAT, OUTPUT_FORMAT } from './constants';
import { IMessageFormat } from './interfaces';
import { Utilities } from './utilities';
import { ExportedVariable, ExportedVariableCollection } from './variables';

type Candidate = {
  variable: ExportedVariable;
  collection: ExportedVariableCollection;
  name: string;
};

function isAlias(value: VariableValue): value is VariableAlias {
  return typeof value === 'object' && value !== null && 'type' in value && value.type === 'VARIABLE_ALIAS';
}

function quoteCss(value: string): string {
  return `"${Array.from(value, char => {
    const code = char.codePointAt(0)!;
    if (char === '"' || char === '\\') return `\\${char}`;
    if (code < 32 || code === 127) return `\\${code.toString(16)} `;
    return char;
  }).join('')}"`;
}

function literal(value: VariableValue, type: VariableResolvedDataType, colorSpace: string): string | undefined {
  if (type === 'STRING' && typeof value === 'string') return quoteCss(value);
  if (type === 'BOOLEAN' && typeof value === 'boolean') return String(value);
  if (type === 'FLOAT' && typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (type === 'COLOR' && typeof value === 'object' && value !== null && 'r' in value && 'g' in value && 'b' in value) {
    const alpha = 'a' in value ? value.a : 1;
    if ([value.r, value.g, value.b, alpha].every(channel => typeof channel === 'number' && channel >= 0 && channel <= 1)) {
      return `color(${colorSpace} ${value.r} ${value.g} ${value.b} / ${alpha})`;
    }
  }
  return undefined;
}

export function formatCssVariables(
  options: IMessageFormat,
  collections: ExportedVariableCollection[],
  profile: DocumentNode['documentColorProfile']
) {
  const warnings: string[] = [];
  const candidates = new Map<string, Candidate>();
  const names = new Set<string>();
  const groups = new Set<string>();
  const colorSpace = profile === 'DISPLAY_P3' ? 'display-p3' : 'srgb';
  if (profile === 'LEGACY') warnings.push('Legacy document variable colors are interpreted as sRGB.');

  for (const collection of collections) {
    if (collection.isExtension) {
      warnings.push(`Extended collection "${collection.name}" is not exported as CSS variables.`);
      continue;
    }
    const group = Utilities.formatVariable(collection.name, NAME_FORMAT.KEBAB_HYPHEN);
    if (!group || groups.has(group)) throw new Error(`CSS variable collection "${collection.name}" is empty or collides after formatting.`);
    groups.add(group);
    if (!collection.modes.some(mode => mode.modeId === collection.defaultModeId)) {
      throw new Error(`CSS variable collection "${collection.name}" has no default mode.`);
    }
    const modes = new Set<string>();
    for (const mode of collection.modes) {
      const name = Utilities.formatVariable(mode.name, NAME_FORMAT.KEBAB_HYPHEN);
      if (!name || modes.has(name)) throw new Error(`Mode "${mode.name}" in "${collection.name}" is empty or collides after formatting.`);
      modes.add(name);
    }
    for (const variable of collection.variables) {
      const part = Utilities.formatVariable(variable.name, NAME_FORMAT.KEBAB_HYPHEN);
      const name = `--figma-${group}-${part}`;
      if (!part || names.has(name)) throw new Error(`CSS variable "${collection.name}/${variable.name}" is empty or collides after formatting.`);
      names.add(name);
      if (!['COLOR', 'FLOAT', 'STRING', 'BOOLEAN'].includes(variable.resolvedType)) {
        warnings.push(`Variable "${collection.name}/${variable.name}" has unsupported type ${variable.resolvedType} and is not exported as CSS.`);
        continue;
      }
      candidates.set(variable.id, { variable, collection, name });
    }
  }
  const validity = new Map<string, boolean>();
  function isValid(id: string, visiting: Set<string>): boolean {
    const cached = validity.get(id);
    if (cached !== undefined) return cached;
    const candidate = candidates.get(id);
    if (!candidate || visiting.has(id)) return false;
    visiting.add(id);
    const valid = candidate.collection.modes.every(mode => {
      const value = candidate.variable.valuesByMode[mode.modeId];
      if (value === undefined) return false;
      if (!isAlias(value)) return literal(value, candidate.variable.resolvedType, colorSpace) !== undefined;
      const target = candidates.get(value.id);
      return !!target && target.variable.resolvedType === candidate.variable.resolvedType && isValid(value.id, visiting);
    });
    visiting.delete(id);
    validity.set(id, valid);
    return valid;
  }
  const valid = Array.from(candidates.values()).filter(candidate => {
    if (isValid(candidate.variable.id, new Set())) return true;
    warnings.push(`Variable "${candidate.collection.name}/${candidate.variable.name}" has an unsupported value or unresolved, cyclic, or incompatible alias and is not exported as CSS.`);
    return false;
  });
  const byCollection = new Map<string, Candidate[]>();
  for (const candidate of valid) {
    const list = byCollection.get(candidate.collection.id) || [];
    list.push(candidate);
    byCollection.set(candidate.collection.id, list);
  }
  const indented = options.format === OUTPUT_FORMAT.SASS || options.format === OUTPUT_FORMAT.STYLUS;
  const block = (selector: string, lines: string[]) => lines.length
    ? `${selector}${indented ? '' : ' {'}\n${lines.map(line => `\t${line}${indented ? '' : ';'}`).join('\n')}\n${indented ? '' : '}'}\n`
    : '';
  const declaration = (candidate: Candidate, modeId: string) => {
    const value = candidate.variable.valuesByMode[modeId];
    const target = isAlias(value) ? candidates.get(value.id)! : undefined;
    const css = target ? `var(${target.name})` : literal(value, candidate.variable.resolvedType, colorSpace);
    return `${candidate.name}: ${css}`;
  };
  let code = block(':root', valid.map(candidate => declaration(candidate, candidate.collection.defaultModeId)));
  for (const collection of collections) {
    const vars = byCollection.get(collection.id) || [];
    const group = Utilities.formatVariable(collection.name, NAME_FORMAT.KEBAB_HYPHEN);
    for (const mode of collection.modes) {
      if (mode.modeId === collection.defaultModeId) continue;
      const modeName = Utilities.formatVariable(mode.name, NAME_FORMAT.KEBAB_HYPHEN);
      code += block(`:root[data-figma-${group}-mode="${modeName}"]`, vars.map(candidate => declaration(candidate, mode.modeId)));
    }
  }
  return { code, warnings, count: valid.length, names: valid.map(candidate => candidate.name) };
}
