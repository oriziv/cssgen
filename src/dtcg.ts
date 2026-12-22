import { NAME_FORMAT } from './constants';
import { Utilities } from './utilities';
import { ExportedVariable, ExportedVariableCollection } from './variables';

type Candidate = {
  variable: ExportedVariable;
  collection: ExportedVariableCollection;
  group: string;
  name: string;
  value: VariableValue;
};

function isAlias(value: VariableValue): value is VariableAlias {
  return typeof value === 'object' && value !== null && 'type' in value && value.type === 'VARIABLE_ALIAS';
}

function colorValue(value: VariableValue, colorSpace: string): { colorSpace: string; components: number[]; alpha?: number } | undefined {
  if (typeof value !== 'object' || value === null || !('r' in value) || !('g' in value) || !('b' in value)) {
    return undefined;
  }
  const { r, g, b } = value;
  const alpha = 'a' in value ? value.a : 1;
  if (![r, g, b, alpha].every(component => typeof component === 'number' && component >= 0 && component <= 1)) {
    return undefined;
  }
  return { colorSpace, components: [r, g, b], alpha };
}

export function formatDtcg(collections: ExportedVariableCollection[], profile: DocumentNode['documentColorProfile']) {
  const warnings: string[] = [];
  const colorSpace = profile === 'DISPLAY_P3' ? 'display-p3' : 'srgb';
  if (profile === 'LEGACY') {
    warnings.push('Legacy document colors are interpreted as sRGB in DTCG output.');
  }
  const candidates = new Map<string, Candidate>();
  const names = new Set<string>();
  const groups = new Set<string>();

  for (const collection of collections) {
    if (collection.isExtension) {
      warnings.push(`Extended collection "${collection.name}" is not represented in DTCG output.`);
      continue;
    }
    const group = Utilities.formatVariable(collection.name, NAME_FORMAT.KEBAB_HYPHEN);
    if (!group || groups.has(group)) {
      throw new Error(`DTCG collection name "${collection.name}" is empty or collides after formatting.`);
    }
    groups.add(group);
    for (const variable of collection.variables) {
      const name = Utilities.formatVariable(variable.name, NAME_FORMAT.KEBAB_HYPHEN);
      const path = `${group}.${name}`;
      if (!name || names.has(path)) {
        throw new Error(`DTCG variable name "${variable.name}" in "${collection.name}" is empty or collides after formatting.`);
      }
      names.add(path);
      const value = variable.valuesByMode[collection.defaultModeId];
      if (variable.resolvedType !== 'COLOR' && variable.resolvedType !== 'FLOAT') {
        warnings.push(`Variable "${collection.name}/${variable.name}" has unsupported DTCG type ${variable.resolvedType}.`);
        continue;
      }
      if (value === undefined || (!isAlias(value) && (
        variable.resolvedType === 'COLOR' ? !colorValue(value, colorSpace) : typeof value !== 'number' || !Number.isFinite(value)
      ))) {
        warnings.push(`Variable "${collection.name}/${variable.name}" has an unsupported default value.`);
        continue;
      }
      candidates.set(variable.id, { variable, collection, group, name, value });
    }
  }

  const validity = new Map<string, boolean>();
  function isValid(id: string, visiting: Set<string>): boolean {
    const cached = validity.get(id);
    if (cached !== undefined) return cached;
    const candidate = candidates.get(id);
    if (!candidate || visiting.has(id)) return false;
    visiting.add(id);
    let valid = true;
    if (isAlias(candidate.value)) {
      const target = candidates.get(candidate.value.id);
      valid = !!target && target.variable.resolvedType === candidate.variable.resolvedType
        && isValid(candidate.value.id, visiting);
    }
    visiting.delete(id);
    validity.set(id, valid);
    return valid;
  }

  const output: Record<string, Record<string, unknown>> = Object.create(null);
  let count = 0;
  for (const candidate of candidates.values()) {
    const { variable, collection, group, name, value } = candidate;
    if (!isValid(variable.id, new Set())) {
      warnings.push(`Variable "${collection.name}/${variable.name}" has an unresolved, cyclic, or incompatible alias.`);
      continue;
    }
    if (!output[group]) output[group] = Object.create(null);
    const target = isAlias(value) ? candidates.get(value.id)! : undefined;
    output[group][name] = {
      $type: variable.resolvedType === 'COLOR' ? 'color' : 'number',
      $value: target ? `{${target.group}.${target.name}}`
        : variable.resolvedType === 'COLOR' ? colorValue(value, colorSpace) : value,
      ...(variable.description ? { $description: variable.description } : {}),
      $extensions: {
        'com.github.oriziv.cssgen': {
          variableId: variable.id,
          defaultModeId: collection.defaultModeId,
          modes: collection.modes,
          valuesByMode: variable.valuesByMode
        }
      }
    };
    count++;
  }
  return { code: JSON.stringify(output, null, 2), count, warnings };
}
