# Theming

The kit's theme is one stylesheet, `theme.css`. It styles every kit element and everything else the framework generates: tooltips, menus, dropdowns, the rich-text editor, validation messages and skeletons. It follows the OS for light, dark and high contrast, and everything in it is driven by CSS custom properties, so you restyle it by overriding a few of them. The values come from design tokens that ship with the package.

```ts
import 'arethesis/components/theme.css';
```

## Restyling with custom properties

Override properties on `:root` to restyle the whole page, or on any container to restyle part of it:

```css
:root {
  --ar-accent: #0b6e4f;
  --ar-accent-hover: #095c42;
  --ar-accent-soft: #e3f3ec;
  --ar-radius: 4px;
  --ar-radius-sm: 3px;
  --ar-font: 'Inter', system-ui, sans-serif;
}

.sidebar {
  --ar-bg: #f4f1ea;
}
```

The theme sets its colors once for light mode on `:root`, and again for dark and high contrast under `[data-theme]`, `[data-contrast]` and media queries on `:root`. A plain `:root { … }` rule after `theme.css` therefore wins in light mode only. To change a color in every mode, repeat it for each, using the same selectors:

```css
:root { --ar-accent: #0b6e4f; }
:root[data-theme='dark'] { --ar-accent: #4cc79a; }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) { --ar-accent: #4cc79a; }
}
```

Fonts, radii and spacing are the same in every mode, so one rule is enough for them. The full list of properties is in [the reference below](#custom-properties).

## Light, dark and high contrast

The theme follows the OS:

- **Dark mode** follows `prefers-color-scheme`.
- **High contrast** follows `prefers-contrast: more`. It uses stronger text, borders and focus rings, and every text color reaches WCAG AAA contrast (7:1). It combines with light or dark.

To let users choose, call `setTheme()` and `setContrast()` from your UI:

```ts
import { setTheme, setContrast, getTheme, getContrast } from 'arethesis/components/theme';

setTheme('dark');        // 'light' | 'dark' | 'system'
setContrast('more');     // 'more' | 'standard' | 'system'
getTheme();              // the theme in effect: 'light' | 'dark'
getContrast();           // the contrast in effect: 'more' | 'standard'
```

- **Markup:** a choice is applied as `data-theme="light|dark"` or `data-contrast="more|standard"` on `<html>`. `'system'` removes the attribute, so the OS decides again. You can set the attributes yourself instead; the CSS only looks at them.
- **Storage:** a choice is saved in localStorage, under `ar-theme` and `ar-contrast` by default. Pass `{ themeKey, contrastKey }` to use other keys, and pass the same keys to every theme function and the boot snippet. If storage is unavailable, the choice still applies to the page.
- **Events:** `ar-theme-change` fires on `<html>` after every change, with `{ theme, contrast }` (the values in effect) as its detail.

```ts
document.documentElement.addEventListener('ar-theme-change', e => {
  const { theme, contrast } = (e as CustomEvent<{ theme: 'light' | 'dark'; contrast: 'more' | 'standard' }>).detail;
  themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
});
```

`getTheme()` and `getContrast()` read the attribute, or the OS preference when there's none. To react to OS changes while following the system, listen to `matchMedia('(prefers-color-scheme: dark)')` yourself; `ar-theme-change` only fires for choices made through the functions.

### Following other tabs

`syncThemeAcrossTabs()` applies choices made in other tabs of the same site as they happen, and fires `ar-theme-change` for them:

```ts
import { syncThemeAcrossTabs } from 'arethesis/components/theme';

const stop = syncThemeAcrossTabs();
```

## No flash of the wrong theme

A saved choice has to be applied before the page first paints, or the page shows the OS theme (often white) for a moment. Add the boot snippet at the top of `<head>`, before any stylesheet. Use either form.

The drop-in script, as a plain (not module) script so it runs before the first paint:

```html
<script src="/node_modules/arethesis/dist/theme-boot.js"></script>
```

Point the `src` wherever your server or build serves the package's `dist/theme-boot.js` (exported as `arethesis/components/theme-boot.js`). If you use other storage keys, set them on the tag with `data-theme-key` and `data-contrast-key`.

Or inline it from your server or build with `themeBootHtml()`, which returns a `<style>` and a `<script>` tag. Pass a `nonce` if your Content Security Policy needs one:

```ts
import { themeBootHtml } from 'arethesis/components/theme';

const head = `<head>${themeBootHtml({ nonce })}<link rel="stylesheet" href="/theme.css">…`;
```

Either way, the snippet applies the saved theme and contrast, and adds a few critical rules: the background, text color and `color-scheme` of every theme, so the first frame is right even before `theme.css` loads. `themeBootScript()` gives you just the script's source, if you build the tags yourself.

If something replaces `<html>` or its attributes after load (some client-side routers do), call `applyStoredTheme()` to apply the saved choices again.

## The Polychrome theme

Polychrome is an optional second palette, the one the examples use. Greek temples and statues were painted in strong colors; the white-marble look is what's left once the paint wears off. Polychrome recolors the theme in those pigments: Egyptian blue, cinnabar, malachite and ochre on limestone in light mode, and terracotta and bone on black glaze in dark mode, like red-figure pottery. It has light, dark and high-contrast variants with the same contrast targets as the default, and smaller corner radii.

```ts
import 'arethesis/components/theme.css';
import 'arethesis/components/theme-polychrome.css'; // after theme.css
```

It only sets custom properties, with the same selectors as `theme.css`, so everything else works the same. For the boot snippet, use `theme-polychrome-boot.js` or `themeBootHtml({ palette: 'polychrome' })`, so the first frame has Polychrome's background.

Polychrome sets `--ar-font-display` to Cinzel (for headings) and `--ar-font-serif` to Gentium Book Plus (for reading text, with polytonic Greek). Both fonts are SIL OFL and are **not bundled**: load them with `@font-face` (the examples self-host them in `examples/shared/fonts/`), or the stacks fall back to system serifs. The default theme defines both properties as system serif stacks.

## Styling rendered content

The theme includes a few classes you can use in your own markup:

| Class | What it does |
| --- | --- |
| `ar-prose` | Styles rendered Markdown or other long-form HTML: headings in `--ar-font-display`, text in `--ar-font-serif`, tables, code and lists. See [the Markdown editor](markdown-editor.md) |
| `ar-visually-hidden` | Hides content visually but keeps it for screen readers |
| `ar-button` | A plain button in the theme's style |
| `ar-skeleton` | A shimmering placeholder line, for loading states |
| `badge`, `tag` | Small rounded labels |

The theme also styles `[data-state='loading']` and `[aria-busy='true']` with a progress cursor, `[data-pending]` (an optimistic change waiting for the server) as slightly faded, and makes `[hidden]` always win over component display rules.

## Design tokens

The theme's values come from design tokens in the [W3C Design Tokens Format](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/) (2025.10): colors, shadows, font stacks, radii and spacing. They ship with the package, so designers and other tools can work from the same source.

| File | Contents |
| --- | --- |
| `arethesis/tokens/arethesis.resolver.json` | A [resolver document](https://www.w3.org/community/reports/design-tokens/CG-FINAL-resolver-20251028/) that combines the files below. Resolve it with `{ "theme": "light" \| "dark" \| "light-high-contrast" \| "dark-high-contrast" }` (default `light`) |
| `arethesis/tokens/base.tokens.json` | Fonts, radii and spacing, shared by every theme |
| `arethesis/tokens/light.tokens.json`, `dark.tokens.json` | Colors and shadows |
| `arethesis/tokens/light-high-contrast.tokens.json`, `dark-high-contrast.tokens.json` | High-contrast overrides, applied on top of light or dark |
| `arethesis/tokens/polychrome.resolver.json` | The Polychrome theme: the same files, with the `polychrome.*.tokens.json` overrides layered on top |
| `arethesis/tokens/polychrome.base.tokens.json`, `polychrome.light.tokens.json` and the rest | Polychrome's overrides for each file above |

- **Colors** use the spec's sRGB form (`colorSpace`, `components`), with a 6-digit `hex` fallback for tools that still expect hex.
- **CSS names:** each token maps to a custom property named after its path, without the `color` group. For example, `color.text.muted` becomes `--ar-text-muted`, `color.surface.2` becomes `--ar-surface-2`, and `radius.sm` becomes `--ar-radius-sm`. A group's own value (`$root`) takes the group's name: `color.accent` is `--ar-accent`.
- **Resolver `version`:** the 2025.10 resolver spec gives two different values for `version`, `2025-10-01` and `2025-11-01`. The tokens use `2025-10-01`, the value in the spec's own property table.

To rebrand, override custom properties as above, or copy the tokens, change them and generate your own CSS with Style Dictionary or a similar tool.

### Contributing to the theme

`theme.css` and `theme-polychrome.css` are generated from `src/kit/tokens/`. Edit the tokens, then run `npm run tokens`. The tests fail if the CSS is out of date, if a token breaks the spec, or if a theme drops below its contrast target.

## API reference

The theme helpers are exported from `arethesis/components/theme`, which defines no elements, and from `arethesis/components`.

### setTheme()

```ts
function setTheme(choice: ThemeChoice, options?: ThemeStorageOptions): void
```

Use the light or dark theme, or follow the OS again with `'system'`. Sets or removes `data-theme` on `<html>`, saves the choice (or removes it for `'system'`), and fires `ar-theme-change`.

| Param | Type | Description |
| --- | --- | --- |
| `choice` | `ThemeChoice` | `'light'`, `'dark'` or `'system'` |
| `options` | `ThemeStorageOptions` | Uses `themeKey` |

### setContrast()

```ts
function setContrast(choice: ContrastChoice, options?: ThemeStorageOptions): void
```

Use high contrast (`'more'`), turn it off (`'standard'`), or follow the OS with `'system'`. Sets or removes `data-contrast` on `<html>`, saves the choice, and fires `ar-theme-change`. Uses `contrastKey` from `options`.

### getTheme()

```ts
function getTheme(): 'light' | 'dark'
```

The theme in effect: the `data-theme` attribute, or the OS preference.

### getContrast()

```ts
function getContrast(): 'more' | 'standard'
```

The contrast in effect: the `data-contrast` attribute, or the OS preference.

### applyStoredTheme()

```ts
function applyStoredTheme(options?: ThemeStorageOptions): void
```

Apply the saved choices to `<html>`, as the boot snippet does. It only sets attributes; it doesn't remove them when nothing is saved.

### syncThemeAcrossTabs()

```ts
function syncThemeAcrossTabs(options?: ThemeStorageOptions): () => void
```

Follow theme and contrast choices made in other tabs (through the `storage` event), and fire `ar-theme-change` for them. Returns a function that stops.

### themeBootHtml()

```ts
function themeBootHtml(options?: ThemeStorageOptions & { nonce?: string; palette?: 'default' | 'polychrome' }): string
```

The `<style>` and `<script>` tags to put at the top of `<head>`, for servers and build tools.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `nonce` | `string` | | A CSP nonce, added to both tags. Characters outside `A–Z a–z 0–9 _ + / = -` are removed |
| `palette` | `'default' \| 'polychrome'` | `'default'` | Which theme's critical styles to include |
| `themeKey` | `string` | `'ar-theme'` | The localStorage key for the theme |
| `contrastKey` | `string` | `'ar-contrast'` | The localStorage key for the contrast |

### themeBootScript()

```ts
function themeBootScript(options?: ThemeStorageOptions): string
```

The boot script's source, without a `<script>` tag. It applies saved choices only; the critical styles are in `CRITICAL_CSS`.

### CRITICAL_CSS, POLYCHROME_CRITICAL_CSS

```ts
const CRITICAL_CSS: string;
const POLYCHROME_CRITICAL_CSS: string;
```

The background, text color and `color-scheme` of every theme and contrast, as CSS, for the default theme and for Polychrome. `themeBootHtml()` includes one of them.

### THEME_STORAGE_KEY, CONTRAST_STORAGE_KEY

```ts
const THEME_STORAGE_KEY = 'ar-theme';
const CONTRAST_STORAGE_KEY = 'ar-contrast';
```

The default localStorage keys.

### ThemeChoice, ContrastChoice

```ts
type ThemeChoice = 'light' | 'dark' | 'system';
type ContrastChoice = 'more' | 'standard' | 'system';
```

### ThemeStorageOptions

```ts
interface ThemeStorageOptions {
  themeKey?: string;
  contrastKey?: string;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `themeKey` | `string` | `'ar-theme'` | The localStorage key for the theme |
| `contrastKey` | `string` | `'ar-contrast'` | The localStorage key for the contrast |

### ar-theme-change

| Event | Target | Detail |
| --- | --- | --- |
| `ar-theme-change` | `document.documentElement` | `{ theme: 'light' \| 'dark', contrast: 'more' \| 'standard' }` |

Fired by `setTheme()`, `setContrast()` and `syncThemeAcrossTabs()`. It doesn't bubble.

### The boot scripts

| File | Description |
| --- | --- |
| `arethesis/components/theme-boot.js` | Applies saved choices and adds the default theme's critical styles. Load with a plain `<script src>` |
| `arethesis/components/theme-polychrome-boot.js` | The same, with Polychrome's critical styles |

| Attribute on the `<script>` | Default | Description |
| --- | --- | --- |
| `data-theme-key` | `ar-theme` | The localStorage key for the theme |
| `data-contrast-key` | `ar-contrast` | The localStorage key for the contrast |

### Custom properties

Every property below is set by `theme.css` for each mode. Colors and shadows change between light, dark and high contrast; fonts, radii and spacing don't.

| Property | Light default | Used for |
| --- | --- | --- |
| `--ar-font` | `system-ui, -apple-system, 'Segoe UI', …, sans-serif` | Interface text |
| `--ar-font-mono` | `ui-monospace, 'SFMono-Regular', 'Menlo', 'Consolas', monospace` | Code and tabular figures |
| `--ar-font-display` | `ui-serif, 'Georgia', 'Times New Roman', serif` | Display headings (in `ar-prose`) |
| `--ar-font-serif` | `ui-serif, 'Georgia', 'Times New Roman', serif` | Long-form reading text and quotations (in `ar-prose`) |
| `--ar-radius` | `10px` | Cards, panels and dialogs |
| `--ar-radius-sm` | `6px` | Buttons, inputs and small controls |
| `--ar-space` | `1rem` | Base spacing unit |
| `--ar-bg` | `#ffffff` | Page and control background |
| `--ar-surface` | `#f7f7fb` | Raised or grouped areas |
| `--ar-surface-2` | `#eef0f6` | Hover and pressed backgrounds; a second surface level |
| `--ar-border` | `#dcdfe8` | Borders and dividers |
| `--ar-text` | `#161a23` | Body text |
| `--ar-text-muted` | `#5b6275` | Secondary text: hints, captions, timestamps |
| `--ar-accent` | `#4f46e5` | Primary actions, links, focus and selection |
| `--ar-accent-hover` | `#4338ca` | The accent on hover |
| `--ar-accent-soft` | `#eef0ff` | Tinted background for selected or highlighted items |
| `--ar-accent-text` | `#ffffff` | Text on an accent background |
| `--ar-accent-2` | `#be185d` | Secondary accent: decoration, second data series, emphasis |
| `--ar-danger` | `#c62828` | Errors and destructive actions |
| `--ar-danger-soft` | `#fdecec` | Background for error messages |
| `--ar-danger-text` | `#ffffff` | Text on a danger background |
| `--ar-success` | `#18794e` | Success states |
| `--ar-success-soft` | `#e6f6ee` | Background for success messages |
| `--ar-success-text` | `#ffffff` | Text on a success background |
| `--ar-warning` | `#a35200` | Warnings |
| `--ar-warning-soft` | `#fff4e5` | Background for warnings |
| `--ar-chart-1` … `--ar-chart-6` | `#4f46e5`, `#db2777`, `#c27803`, `#0d9488`, `#7c3aed`, `#4d7c0f` | Chart series colors, in order. See [the chart](chart.md) |
| `--ar-shadow` | a soft two-layer shadow | Cards and panels |
| `--ar-shadow-lg` | a larger shadow | Menus, popovers and dragged items |
| `--ar-focus` | a 3px ring of `--ar-accent` at 35% (solid in high contrast) | Focus rings, as a `box-shadow` |

Some elements read properties of their own, which the theme doesn't set on `:root`:

| Property | Default | Element |
| --- | --- | --- |
| `--ar-table-height` | `32rem` | The scrolling height of [`<a-data-table>`](data-table.md) |
| `--ar-sheet-height` | `28rem` | The scrolling height of [`<a-sheet>`](sheet.md) |
| `--ar-flex-gap` | `1rem` | The gap between panels in [`<a-flex-view>`](flex-view.md) |
| `--ar-item-size` | `3rem` | The estimated item height in a virtualized [`<a-list>`](list.md) |
| `--ar-md-height`, `--ar-md-font`, `--ar-md-pad` | `32rem`, `0.95rem/1.7 var(--ar-font-mono)`, `1rem 1.25rem 2rem` | [`<a-markdown-editor>`](markdown-editor.md)'s height, font and padding (set on `.ar-md`) |
| `--ar-tree-depth` | set per item | A [`<a-tree>`](tree.md) item's depth, 0 at the top, for indentation |
