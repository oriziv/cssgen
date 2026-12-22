# figma-sass-less-plugin

[CSSGen on Figma Community](https://www.figma.com/community/plugin/742750636238601912/cssgen)

> Generate SCSS or LESS from Figma document (Plugin)

Easily generate variables and mixins from Figma styles

What is supported:

|                 | SCSS | LESS | CSS |
| --------------- | :--: | :--: | :-: |
| color variables |  •   |  •   |  •  |
| text styles     |  •   |  •   |     |

JSON output also includes local Figma variable collections, their modes, values,
aliases (by variable ID), descriptions, scopes, and web/native code syntax.
Extended collections include inherited variable values for their modes. Aliases
to library variables retain their IDs but are not resolved or included in the
export.

Enable **Export variables as CSS** to add local color, number, string, and
boolean variables as CSS custom properties in CSS and preprocessor output.
The default mode is defined on `:root`; other modes are selected on the root
element with `data-figma-<collection>-mode="<mode>"`. Names use kebab case
and a `--figma-` prefix. Aliases work between exported local variables.
Extended collections, composed colors, unresolved aliases, and other variable
types are not exported as CSS and generate warnings. Modes must be set on the
root element; nested theme scopes are not supported. Variable export remains
file-wide regardless of style scope.

Grid styles are included in JSON with their Figma layout-grid properties; an
automatic track count is represented as `"AUTO"`. CSS and preprocessor output
provides separate, approximate grid classes or mixins for visible row and
column overlays. Square overlays, hidden grids, and automatic stretched tracks
cannot be converted directly and are noted in output comments. Figma layout
grids are visual guides, not CSS layouts, so review the generated rules.

Regular JSON also includes source paint layers, text properties, effects,
variable bindings, and available local custom animation styles under
`figmaStyles`, even where CSS conversion is incomplete. Custom animation
styles are excluded when filtering by page or selection. Image paints retain
their asset hashes; enable image embedding for the converted image data URL.

The **Style scope** option can restrict local styles to those used by the
current page or selected layers and their descendants, including mixed text
styles. Library styles are not exported. JSON variable collections remain
file-wide regardless of the selected style scope.

**DTCG JSON** exports local, non-extended Figma COLOR and FLOAT variables in
the Design Tokens Community Group 2025.10 format. Values and aliases use each
collection's default mode; other modes are retained as Figma-specific
`$extensions`, not applied automatically by DTCG consumers. Unsupported types,
extended collections, and unresolved aliases are reported in the plugin.
Style scope does not filter variables, and Figma styles are not included in
DTCG output. The regular JSON format retains additional Figma-specific data.
Legacy document colors are interpreted as sRGB and flagged in a warning.

Export warnings flag known lossy or unsupported paints, effects, grid
conversions, duplicate formatted style names, and unavailable variable aliases.
Review warnings before using the generated output; they are not an exhaustive
validation of every Figma feature.

Enable **Embed image fills** to export the top visible image in a paint style
as an inline PNG, JPEG, GIF, or WebP data URL. The image bytes become part of
the generated output, which can substantially increase its size. Figma image
crop, scaling, filters, opacity, and blending are not reproduced; the plugin
warns about this limitation. Missing or unsupported assets stop the export
with an error.

Enable **Export selected layouts** to include auto-layout frames in the
selection and their descendants, independent of style scope. JSON contains
selected container properties; CSS and preprocessor formats produce
approximate flex/grid container rules. Child sizing, positioning, stacking,
and other node properties are not fully represented, and unsupported cases
are reported. A selection is required. DTCG output excludes layouts.

## Contributing

### Setup

Install dependencies:

```bash
npm i
```

Start development environment:

```bash
npm start
```

Build the plugin for production:

```bash
npm run build
```

For local testing without building, download the `build-files` artifact from a
successful CI run and extract it. In Figma, import the extracted `manifest.json`
as a development plugin; keep the `dist` folder alongside the manifest.
Existing artifacts do not update when the source changes: rebuild locally or
download an artifact from a CI run that includes the changes.

#### Troubleshooting Figma imports

CSSGen is a plugin, not a widget. In the Figma desktop app, open a design file
and use **Plugins > Development > Import new plugin from manifest** to select
the extracted `manifest.json`. Do not add `containsWidget` to the manifest:
that field is for widgets.

If Figma reports `Expected "manifest.containsWidget" to have type true` even
when importing from the Plugins menu, it is applying widget validation. Capture
the menu used and the error message when reporting the issue to
[Figma support](https://help.figma.com/).

### Commit Style with [Commitizen](http://commitizen.github.io/cz-cli/)

To commit in this repository use `git-cz` (with `commitizen` installed globally) or `npm run commit` when committing.

You'll be prompted to fill in any required fields and your commit messages will be formatted according to the standards defined by project maintainers:

```bash
$ npm run commit

cz-cli@4.0.3, cz-conventional-changelog@3.0.2

? Select the type of change that you're committing: (Use arrow keys)
❯ feat:     A new feature
  fix:      A bug fix
  docs:     Documentation only changes
  style:    Changes that do not affect the meaning of the code (white-space, formatting, ...
  refactor: A code change that neither fixes a bug nor adds a feature
  perf:     A code change that improves performance
  test:     Adding missing tests or correcting existing tests
(Move up and down to reveal more choices)
```

### Releases & Changelog

To publish new version:

```bash
# update changelogs interactively
npm run changelog

# push commit and tags
npm run release
```

---
