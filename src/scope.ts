import { EXPORT_SCOPE } from './constants';

export async function collectScopedStyleIds(scope?: EXPORT_SCOPE): Promise<Set<string> | undefined> {
  if (!scope || scope === EXPORT_SCOPE.ALL) return undefined;
  if (scope !== EXPORT_SCOPE.PAGE && scope !== EXPORT_SCOPE.SELECTION) {
    throw new Error('Invalid export scope.');
  }

  await figma.currentPage.loadAsync();
  const roots = scope === EXPORT_SCOPE.PAGE
    ? figma.currentPage.children
    : figma.currentPage.selection;
  if (scope === EXPORT_SCOPE.SELECTION && roots.length === 0) {
    throw new Error('Select at least one layer to export styles used in the selection.');
  }

  const ids = new Set<string>();
  const add = (value: string | symbol) => {
    if (typeof value === 'string' && value) ids.add(value);
  };
  const visit = (node: SceneNode) => {
    if ('fillStyleId' in node) add(node.fillStyleId);
    if ('strokeStyleId' in node) add(node.strokeStyleId);
    if ('effectStyleId' in node) add(node.effectStyleId);
    if ('gridStyleId' in node) add(node.gridStyleId);
    if ('textStyleId' in node) add(node.textStyleId);
    if ('getStyledTextSegments' in node) {
      for (const segment of node.getStyledTextSegments(['fillStyleId', 'textStyleId'])) {
        add(segment.fillStyleId);
        add(segment.textStyleId);
      }
    }
    if ('children' in node) {
      for (const child of node.children) visit(child);
    }
  };
  for (const root of roots) visit(root);
  return ids;
}
