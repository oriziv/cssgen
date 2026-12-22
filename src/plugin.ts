import { IMessageFormat } from './interfaces';
import { COMMAND_TYPE, EXPORT_SCOPE, OUTPUT_FORMAT } from './constants';
import { formatTextStyleCode, generateTextStyles } from './textStyles';
import { formatEffectStylesCode, generateEffectStyles } from './effectStyles';
import { formatPaintStylesCode, generatePaintsStyles } from './paintStyles';
import { exportVariableCollections } from './variables';
import { formatGridStylesCode, generateGridStyles, gridStylesToJson } from './gridStyles';
import { collectScopedStyleIds } from './scope';
import { formatDtcg } from './dtcg';
import { collectStyleWarnings, collectVariableWarnings } from './diagnostics';
import { collectSelectedLayouts, formatLayouts } from './layouts';
import { formatCssVariables } from './cssVariables';
import { Utilities } from './utilities';
import { styleSource } from './styleSource';

// Display UI
figma.showUI(__html__, {
  height: 700,
  width: 500,
  themeColors: true
});

// Define listener to message from the ui and choose what to do based on the command type
figma.ui.onmessage = (message: IMessageFormat) => {
  switch (message.command) {
    case COMMAND_TYPE.DOWNLOAD:
      generateCode(message, COMMAND_TYPE.DOWNLOAD);
      break;
    case COMMAND_TYPE.GENERATE_CODE:
      generateCode(message);
      break;
    default:
      break;
  }
};


function generateCode(message: IMessageFormat, command = COMMAND_TYPE.GENERATE_CODE) {
  figma.ui.postMessage({ command: COMMAND_TYPE.CLEAN });

  // Let the UI clear the previous result before generating the next one.
  setTimeout(async () => {
    try {
      if (message.format === OUTPUT_FORMAT.DTCG) {
        const result = formatDtcg(await exportVariableCollections(), figma.root.documentColorProfile);
        if (message.includeLayouts) result.warnings.push('DTCG output does not include selected layouts.');
        figma.ui.postMessage({ ...result, command });
        return;
      }
      const styleIds = await collectScopedStyleIds(message.scope);
      const layouts = message.includeLayouts ? await collectSelectedLayouts() : [];
      const [rawPaints, rawEffects, rawTexts, gridStyles] = await Promise.all([
        figma.getLocalPaintStylesAsync(),
        figma.getLocalEffectStylesAsync(),
        figma.getLocalTextStylesAsync(),
        generateGridStyles(styleIds)
      ]);
      const scoped = <T extends { id: string }>(styles: T[]) => styleIds ? styles.filter(style => styleIds.has(style.id)) : styles;
      const paints = scoped(rawPaints);
      const effects = scoped(rawEffects);
      const texts = scoped(rawTexts);
      const [paintStyles, effectStyles, textStyles] = await Promise.all([
        generatePaintsStyles(message, undefined, paints),
        generateEffectStyles(message, undefined, effects),
        generateTextStyles(message, undefined, texts)
      ]);
      const warnings = collectStyleWarnings(message, paints, texts, effects, gridStyles);
      let generatedCode = '';
      let variableCount = 0;
      let animationCount = 0;

      if (message.format === OUTPUT_FORMAT.JSON) {
        const paintStylesJson = JSON.parse(formatPaintStylesCode(message, paintStyles));
        const textStylesJson = JSON.parse(formatTextStyleCode(message, textStyles));
        const effectStylesJson = JSON.parse(formatEffectStylesCode(message, effectStyles));
        const variableCollections = await exportVariableCollections();
        warnings.push(...collectVariableWarnings(variableCollections));
        variableCount = variableCollections.reduce((total, collection) => total + collection.variables.length, 0);
        let animations: CustomAnimationStyle[] = [];
        if (message.scope && message.scope !== EXPORT_SCOPE.ALL) {
          warnings.push('Custom animation styles are excluded when filtering styles by page or selection.');
        } else if (typeof figma.getLocalCustomAnimationStylesAsync === 'function') {
          animations = await figma.getLocalCustomAnimationStylesAsync();
        } else {
          warnings.push('This Figma version does not expose custom animation styles.');
        }
        animationCount = animations.length;
        const combinedJson = {
          variables: {
            ...paintStylesJson.variables,
          },
          textStyles: {
            ...textStylesJson.textStyles,
            ...effectStylesJson.textStyles
          },
          effectStyles: {
            ...effectStylesJson.effects
          },
          figmaVariableCollections: variableCollections,
          gridStyles: gridStylesToJson(gridStyles),
          figmaStyles: styleSource(paints, texts, effects, animations),
          ...(message.includeLayouts ? { autoLayouts: layouts } : {})
        };

        generatedCode = JSON.stringify(combinedJson, null, 2);
      } else {
        generatedCode += formatPaintStylesCode(message, paintStyles);
        generatedCode += formatTextStyleCode(message, textStyles);
        generatedCode += formatEffectStylesCode(message, effectStyles);
        generatedCode += formatGridStylesCode(message, gridStyles);
        if (message.includeVariables) {
          const result = formatCssVariables(message, await exportVariableCollections(), figma.root.documentColorProfile);
          if (message.format === OUTPUT_FORMAT.CSS) {
            const paintNames = new Set(paints.map(style => `--${Utilities.formatVariable(`${message.usePrefix ? 'color-' : ''}${style.name}`, message.nameFormat)}`));
            const collision = result.names.find(name => paintNames.has(name));
            if (collision) throw new Error(`Figma variable ${collision} collides with a paint style.`);
          }
          generatedCode += result.code;
          warnings.push(...result.warnings);
          variableCount = result.count;
        }
        const layoutOutput = formatLayouts(message, layouts);
        generatedCode += layoutOutput.code;
        warnings.push(...layoutOutput.warnings);
      }

      const styleCount = message.format === OUTPUT_FORMAT.JSON
        ? paints.length + effects.length + texts.length
        : paintStyles.reduce((total, style) => total + Object.keys(style.styles).length, 0)
          + effectStyles.reduce((total, style) => total + Object.keys(style.styles).length, 0)
          + textStyles.reduce((total, style) => total + Object.keys(style.styles).length, 0);
      const count = styleCount
        + variableCount
        + gridStyles.length
        + layouts.length
        + animationCount;
      figma.ui.postMessage({ code: generatedCode, count: count, command: command, warnings });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      figma.ui.postMessage({ command: COMMAND_TYPE.ERROR, error: errorMessage });
    }
  });
}
