import { OUTPUT_FORMAT } from "./constants";
import { IMessageFormat, IOutputStyle } from "./interfaces";
import { Utilities } from "./utilities";


export async function generatePaintsStyles(pluginOptions: IMessageFormat, styleIds?: ReadonlySet<string>, source?: PaintStyle[]): Promise<IOutputStyle[]> {
    let output: IOutputStyle[] = [{ styles: {} }];
    const paintStyles = source || await figma.getLocalPaintStylesAsync();
    const images = new Map<string, string>();
    for (const style of paintStyles) {
        if (styleIds && !styleIds.has(style.id)) continue;
        let styleOutput: IOutputStyle = { styles: {} };
        if (!style.paints || !style.paints.length) {
            continue;
        }

        const visiblePaints = style.paints.filter(p => p.visible !== false).reverse();
        if (!visiblePaints.length) {
            continue;
        }

        const type = visiblePaints[0].type;
        if (type === 'SOLID') {
            const paint = visiblePaints[0] as SolidPaint;
            const color = paint.color;
            const opacity = paint.opacity;
            const val = Utilities.getColorValue(color, opacity !== undefined ? opacity : 1, pluginOptions.colorMode);
            styleOutput.styles[style.name] = val;
        };

        if (type === 'GRADIENT_LINEAR' || type === 'GRADIENT_RADIAL' || type === 'GRADIENT_ANGULAR') {
            const paint = visiblePaints[0] as GradientPaint;
            const val = Utilities.getGradientValue(paint, paint.opacity, pluginOptions.colorMode);
            styleOutput.styles[style.name] = val;
        }
        if (type === 'IMAGE' && pluginOptions.embedImages) {
            const paint = visiblePaints[0] as ImagePaint;
            if (!paint.imageHash) {
                throw new Error(`Image paint in style "${style.name}" has no image asset.`);
            }
            let value = images.get(paint.imageHash);
            if (!value) {
                const image = figma.getImageByHash(paint.imageHash);
                if (!image) throw new Error(`Image asset for style "${style.name}" could not be loaded.`);
                const bytes = await image.getBytesAsync();
                const mime = imageMimeType(bytes);
                if (!mime) throw new Error(`Image asset for style "${style.name}" has an unsupported format.`);
                value = `url("data:${mime};base64,${figma.base64Encode(bytes)}")`;
                images.set(paint.imageHash, value);
            }
            styleOutput.styles[style.name] = value;
        }
        if (style.description) {
            styleOutput.description = style.description;
        }
        output.push(styleOutput);
    }
    return output;
}

function imageMimeType(bytes: Uint8Array): string | undefined {
    const starts = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
    if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
    if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
    if (starts([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || starts([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) return 'image/gif';
    if (starts([0x52, 0x49, 0x46, 0x46]) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
}


export function formatPaintStylesCode(pluginOptions: IMessageFormat, paintStyles: IOutputStyle[]): string {
    if (pluginOptions.format === OUTPUT_FORMAT.JSON) {
        const jsonOutput = {
            variables: {},
            textStyles: {}
        };
        paintStyles.forEach(paintStyle => {
            for (const key in paintStyle.styles) {
                const colorPrefix = pluginOptions.usePrefix ? 'color-' : '';
                const formattedKey = Utilities.formatVariable(
                    `${colorPrefix}${key}`,
                    pluginOptions.nameFormat
                );
                const val = paintStyle.styles[key];
                jsonOutput.variables[formattedKey] = {
                    value: val,
                    ...(paintStyle.description && { description: paintStyle.description })
                };
            }
        });
        return JSON.stringify(jsonOutput, null, 2);
    } else {
        let generatedCode = '';
        let delimeter = pluginOptions.format === OUTPUT_FORMAT.STYLUS ? ' = ' : ': ';
        let closingDelimeter = Utilities.getClosingDelimeter(pluginOptions.format);
        paintStyles.forEach(paintStyle => {
            if (pluginOptions.addComments && paintStyle.description) {
                generatedCode += `\n/* ${paintStyle.description} */\n`;
            }
            for (const key in paintStyle.styles) {
                const val = paintStyle.styles[key];
                const colorPrefix = pluginOptions.usePrefix ? 'color-' : '';
                const preprocessorVariable = `${Utilities.getVariablePrefix(pluginOptions.format)}${Utilities.formatVariable(
                    `${colorPrefix}${key}`,
                    pluginOptions.nameFormat
                )}${delimeter}${val}${closingDelimeter}\n`;
                generatedCode += preprocessorVariable;
            }
        })

        // In case of CSS we wrap it inside root element
        if (pluginOptions.format === OUTPUT_FORMAT.CSS) {
            generatedCode = `:root {\n${generatedCode}}\n`;
        }
        return generatedCode;
    }
}
