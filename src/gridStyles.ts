import { IMessageFormat } from './interfaces';
import { formatNumericValue, Utilities } from './utilities';

export async function generateGridStyles(styleIds?: ReadonlySet<string>): Promise<GridStyle[]> {
  const styles = await figma.getLocalGridStylesAsync();
  return styleIds ? styles.filter(style => styleIds.has(style.id)) : styles;
}

export function gridStylesToJson(styles: GridStyle[]) {
  return styles.map(style => ({
    id: style.id,
    name: style.name,
    description: style.description,
    boundVariables: style.boundVariables,
    layoutGrids: style.layoutGrids.map(grid => (
      grid.pattern !== 'GRID' && grid.count === Infinity ? { ...grid, count: 'AUTO' } : grid
    ))
  }));
}

export function formatGridStylesCode(options: IMessageFormat, styles: GridStyle[]): string {
  let output = '';
  const end = Utilities.getClosingDelimeter(options.format);
  const open = Utilities.getOpeningScopeDelimeter(options.format);
  const close = Utilities.getClosingScopeDelimeter(options.format);
  const brackets = Utilities.getFunctionBracket(options.format);

  for (const style of styles) {
    style.layoutGrids.forEach((grid, index) => {
      const name = Utilities.formatVariable(`${style.name}-${index + 1}`, options.nameFormat);
      if (grid.visible === false) {
        output += `/* Grid ${name}: hidden in Figma; not converted. */\n`;
        return;
      }
      if (grid.pattern === 'GRID') {
        output += `/* Grid ${name}: square overlay has no direct CSS grid equivalent. */\n`;
        return;
      }
      if (grid.count === Infinity && grid.alignment === 'STRETCH') {
        output += `/* Grid ${name}: automatic stretched tracks require a minimum size; not converted. */\n`;
        return;
      }
      if (grid.alignment !== 'STRETCH' && (!grid.sectionSize || grid.sectionSize <= 0)) {
        output += `/* Grid ${name}: track size is missing or invalid; not converted. */\n`;
        return;
      }
      if (grid.count !== Infinity && (!Number.isInteger(grid.count) || grid.count <= 0)) {
        output += `/* Grid ${name}: track count is invalid; not converted. */\n`;
        return;
      }

      const column = grid.pattern === 'COLUMNS';
      const axis = column ? 'column' : 'row';
      const size = grid.alignment === 'STRETCH'
        ? 'minmax(0, 1fr)'
        : formatNumericValue(grid.sectionSize!, 'px');
      const count = grid.count === Infinity ? 'auto-fill' : grid.count;
      const declarations: [string, string][] = [
        ['display', 'grid'],
        [`grid-template-${axis}s`, `repeat(${count}, ${size})`],
        [`${axis}-gap`, formatNumericValue(grid.gutterSize, 'px')]
      ];

      if (grid.alignment === 'CENTER') {
        declarations.push([column ? 'justify-content' : 'align-content', 'center']);
      } else if (grid.alignment === 'MAX') {
        declarations.push([column ? 'justify-content' : 'align-content', 'end']);
      }
      const offset = grid.offset || 0;
      if (offset && grid.alignment !== 'CENTER') {
        declarations.push(['box-sizing', 'border-box']);
        const start = column ? 'padding-left' : 'padding-top';
        const finish = column ? 'padding-right' : 'padding-bottom';
        const value = formatNumericValue(offset, 'px');
        if (grid.alignment !== 'MAX') declarations.push([start, value]);
        if (grid.alignment === 'MAX' || grid.alignment === 'STRETCH') declarations.push([finish, value]);
      }

      const prefix = Utilities.getMixinPrefix(options.format, name, options.nameFormat, 'grid', options.usePrefix);
      output += `/* Approximation of a Figma layout overlay; review before use. */\n${prefix}${brackets} ${open}\n`;
      for (const [property, value] of declarations) {
        output += `\t${property}: ${value}${end}\n`;
      }
      output += `${close}\n`;
    });
  }
  return output;
}
