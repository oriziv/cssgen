import { IMessageFormat } from './interfaces';
import { formatNumericValue, Utilities } from './utilities';

type FlexLayout = {
  id: string;
  name: string;
  layoutMode: 'HORIZONTAL' | 'VERTICAL';
  paddingTop: number;
  paddingRight: number;
  paddingBottom: number;
  paddingLeft: number;
  itemSpacing: number;
  counterAxisSpacing: number | null;
  layoutWrap: AutoLayoutMixin['layoutWrap'];
  primaryAxisAlignItems: AutoLayoutMixin['primaryAxisAlignItems'];
  counterAxisAlignItems: AutoLayoutMixin['counterAxisAlignItems'];
  counterAxisAlignContent: AutoLayoutMixin['counterAxisAlignContent'];
  primaryAxisSizingMode: AutoLayoutMixin['primaryAxisSizingMode'];
  counterAxisSizingMode: AutoLayoutMixin['counterAxisSizingMode'];
  itemReverseZIndex: boolean;
  strokesIncludedInLayout: boolean;
};

type GridLayout = {
  id: string;
  name: string;
  layoutMode: 'GRID';
  gridRowSizes: GridTrackSize[];
  gridColumnSizes: GridTrackSize[];
  gridRowGap: number;
  gridColumnGap: number;
  gridAutoTracks: GridLayoutMixin['gridAutoTracks'];
  gridItemsPositioning: GridLayoutMixin['gridItemsPositioning'];
};

export type ExportedLayout = FlexLayout | GridLayout;

export async function collectSelectedLayouts(): Promise<ExportedLayout[]> {
  await figma.currentPage.loadAsync();
  if (!figma.currentPage.selection.length) {
    throw new Error('Select at least one layer to export layouts.');
  }
  const layouts: ExportedLayout[] = [];
  const pending: SceneNode[] = [...figma.currentPage.selection];
  const seen = new Set<string>();
  while (pending.length) {
    const node = pending.pop()!;
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    if ('children' in node) pending.push(...node.children);
    if (!('layoutMode' in node) || node.layoutMode === 'NONE') continue;
    if (node.layoutMode === 'GRID') {
      layouts.push({
        id: node.id, name: node.name, layoutMode: 'GRID',
        gridRowSizes: node.gridRowSizes.map(track => ({ type: track.type, value: track.value })),
        gridColumnSizes: node.gridColumnSizes.map(track => ({ type: track.type, value: track.value })),
        gridRowGap: node.gridRowGap, gridColumnGap: node.gridColumnGap,
        gridAutoTracks: node.gridAutoTracks, gridItemsPositioning: node.gridItemsPositioning
      });
    } else {
      layouts.push({
        id: node.id, name: node.name, layoutMode: node.layoutMode,
        paddingTop: node.paddingTop, paddingRight: node.paddingRight,
        paddingBottom: node.paddingBottom, paddingLeft: node.paddingLeft,
        itemSpacing: node.itemSpacing, counterAxisSpacing: node.counterAxisSpacing,
        layoutWrap: node.layoutWrap, primaryAxisAlignItems: node.primaryAxisAlignItems,
        counterAxisAlignItems: node.counterAxisAlignItems, counterAxisAlignContent: node.counterAxisAlignContent,
        primaryAxisSizingMode: node.primaryAxisSizingMode, counterAxisSizingMode: node.counterAxisSizingMode,
        itemReverseZIndex: node.itemReverseZIndex, strokesIncludedInLayout: node.strokesIncludedInLayout
      });
    }
  }
  return layouts;
}

export function formatLayouts(options: IMessageFormat, layouts: ExportedLayout[]) {
  let code = '';
  const warnings: string[] = [];
  const end = Utilities.getClosingDelimeter(options.format);
  const open = Utilities.getOpeningScopeDelimeter(options.format);
  const close = Utilities.getClosingScopeDelimeter(options.format);
  const brackets = Utilities.getFunctionBracket(options.format);
  const align: Record<string, string> = {
    MIN: 'flex-start', MAX: 'flex-end', CENTER: 'center', BASELINE: 'baseline',
    SPACE_BETWEEN: 'space-between', SPACE_AROUND: 'space-around', SPACE_EVENLY: 'space-evenly'
  };
  const px = (value: number) => formatNumericValue(value, 'px');
  for (const layout of layouts) {
    warnings.push(`Layout "${layout.name}" is approximate: child placement, sizing, and other node properties require review.`);
    const declarations: [string, string][] = [];
    if (layout.layoutMode === 'GRID') {
      const tracks = (sizes: GridTrackSize[]) => sizes.map(track => {
        if (track.type === 'HUG') return 'fit-content(100%)';
        if (track.type === 'FLEX') return `${track.value === undefined ? 1 : track.value}fr`;
        if (track.value === undefined) throw new Error(`Grid layout "${layout.name}" has a fixed track without a size.`);
        return px(track.value);
      }).join(' ');
      declarations.push(
        ['display', 'grid'],
        ['grid-template-columns', tracks(layout.gridColumnSizes)],
        ['grid-template-rows', tracks(layout.gridRowSizes)],
        ['column-gap', px(layout.gridColumnGap)],
        ['row-gap', px(layout.gridRowGap)]
      );
      if (layout.gridAutoTracks !== 'NONE' || layout.gridItemsPositioning === 'MANUAL') {
        warnings.push(`Grid layout "${layout.name}" uses automatic tracks or manual placement not reproduced in CSS.`);
      }
    } else {
      declarations.push(
        ['display', 'flex'],
        ['flex-direction', layout.layoutMode === 'HORIZONTAL' ? 'row' : 'column'],
        ['flex-wrap', layout.layoutWrap === 'WRAP' ? 'wrap' : 'nowrap'],
        ['justify-content', align[layout.primaryAxisAlignItems]],
        ['align-items', align[layout.counterAxisAlignItems]],
        ['padding', [layout.paddingTop, layout.paddingRight, layout.paddingBottom, layout.paddingLeft].map(px).join(' ')]
      );
      if (layout.strokesIncludedInLayout) declarations.push(['box-sizing', 'border-box']);
      if (layout.itemSpacing >= 0) {
        declarations.push([layout.layoutMode === 'HORIZONTAL' ? 'column-gap' : 'row-gap', px(layout.itemSpacing)]);
      } else {
        warnings.push(`Layout "${layout.name}" has negative spacing, which CSS gap cannot represent.`);
      }
      if (layout.layoutWrap === 'WRAP' && layout.counterAxisSpacing !== null) {
        declarations.push([layout.layoutMode === 'HORIZONTAL' ? 'row-gap' : 'column-gap', px(layout.counterAxisSpacing)]);
        if (layout.counterAxisAlignContent === 'SPACE_BETWEEN') declarations.push(['align-content', 'space-between']);
      }
      if (layout.itemReverseZIndex) warnings.push(`Layout "${layout.name}" has reversed child stacking, which is not exported.`);
    }
    const name = Utilities.formatVariable(`${layout.name}-${layout.id}`, options.nameFormat);
    const prefix = Utilities.getMixinPrefix(options.format, name, options.nameFormat, 'layout', options.usePrefix);
    code += `/* Approximate container layout; child properties are not included. */\n${prefix}${brackets} ${open}\n`;
    for (const [property, value] of declarations) code += `\t${property}: ${value}${end}\n`;
    code += `${close}\n`;
  }
  return { code, warnings };
}
