# Component kit

The component kit is a set of ready-made, accessible custom elements built on the framework: a data table, a spreadsheet, charts, lists, forms, dashboards, a kanban board, and the everyday pieces (comboboxes, tabs, dialogs, toasts, trees, a calendar, a command palette and a Markdown editor). They render into the Light DOM, so your CSS reaches them, and they read and write the same store as the rest of your app.

## Import the kit

Import everything at once, or one element at a time. Importing an element's module defines its tag, so there's nothing else to register.

```ts
import 'arethesis/components';             // every element
import 'arethesis/components/data-table';  // or just <a-data-table>
import 'arethesis/components/theme.css';   // the theme
```

| Import | What you get |
| --- | --- |
| `arethesis/components` | Every element defined, plus every class, helper and type the kit exports |
| `arethesis/components/<name>` | One element defined, and its class. `dialog` also exports `confirm()`, and `toast` exports `toast()` and `connectToasts()` |
| `arethesis/components/theme` | The theme helpers (`setTheme`, `themeBootHtml` and the rest) without defining any element |
| `arethesis/components/theme.css` | The theme stylesheet |
| `arethesis/components/theme-polychrome.css` | The optional Polychrome palette, loaded after `theme.css` |
| `arethesis/components/theme-boot.js`, `theme-polychrome-boot.js` | The flash-free boot script, for a plain `<script src>` |
| `arethesis/tokens/*` | The design tokens the theme is built from |

Configuration types (`CalendarConfig`, `TreeConfig` and so on) and helpers such as `storeSource`, `initials` or `renderMarkdown` are exported from `arethesis/components`. Importing from it defines every element, which is a side effect your bundler keeps. If you only want one element in your bundle, import its own module, and use `import type` for the types:

```ts
import 'arethesis/components/tree';
import type { TreeConfig } from 'arethesis/components';
```

Without a bundler, load `arethesis/cdn/components.min.js`, which defines every element.

Elements that load data use the page's Arethesis instance, so call `getArethesis().init()` first. See [Getting started](getting-started.md).

## The theme

`theme.css` styles the kit and everything else the framework generates: tooltips, menus, dropdowns, the rich-text editor, validation messages and skeletons. It follows the OS for light, dark and high contrast, and you can override any of it with CSS custom properties:

```css
:root {
  --ar-accent: #0b6e4f;
  --ar-radius: 4px;
  --ar-font: 'Inter', system-ui, sans-serif;
}
```

[Theming](kit/theming.md) covers switching themes from your UI, avoiding a flash of the wrong theme, the Polychrome palette, every custom property and the design tokens.

## Elements

| Element | Import | What it is |
| --- | --- | --- |
| [`<a-data-table>`](kit/data-table.md) | `arethesis/components/data-table` | An ARIA grid over a list: sorting, resizable columns, infinite scroll, virtualization and inline editing |
| [`<a-sheet>`](kit/sheet.md) | `arethesis/components/sheet` | A spreadsheet with formulas, range selection, clipboard, fill and undo |
| [`<a-chart>`](kit/chart.md) | `arethesis/components/chart` | Line, area, bar and stacked-bar charts in SVG, with a data table for screen readers |
| [`<a-list>`](kit/list.md) | `arethesis/components/list` | A list from templates in the markup, with no JavaScript |
| [`<a-form>`](kit/form.md) | `arethesis/components/form` | Validation, submission and server errors for a plain `<form>` |
| [`<a-flex-view>`](kit/flex-view.md) | `arethesis/components/flex-view` | A dashboard of panels users can reorder and resize |
| [`<a-kanban>`](kit/kanban.md) | `arethesis/components/kanban` | A board of cards in columns, moved by mouse, touch or keyboard |
| [`<a-combobox>`](kit/combobox.md) | `arethesis/components/combobox` | A text field with suggestions, from the markup or a search |
| [`<a-tabs>`](kit/tabs.md) | `arethesis/components/tabs` | Tabs over plain headings and sections |
| [`<a-dialog>`](kit/dialog.md) | `arethesis/components/dialog` | A native `<dialog>` whose `open()` returns a promise, and `confirm()` |
| [`<a-toast>`](kit/toast.md) | `arethesis/components/toast` | Short notifications, `toast()` and `connectToasts()` |
| [`<a-tree>`](kit/tree.md) | `arethesis/components/tree` | A tree whose branches load as they're opened |
| [`<a-calendar>`](kit/calendar.md) | `arethesis/components/calendar` | A month grid to pick a date or a range, which can show events |
| [`<a-presence>`](kit/presence.md) | `arethesis/components/presence` | Who else is here, as a row of avatars |
| [`<a-countdown>`](kit/countdown.md) | `arethesis/components/countdown` | The time left until a moment, kept current |
| [`<a-pagination>`](kit/pagination.md) | `arethesis/components/pagination` | Page links that are real links, for crawlers and client navigation |
| [`<a-diff>`](kit/diff.md) | `arethesis/components/diff` | What changed between two texts, by word, line or character |
| [`<a-command-palette>`](kit/command-palette.md) | `arethesis/components/command-palette` | A Ctrl/Cmd+K launcher for commands and data |
| [`<a-markdown-editor>`](kit/markdown-editor.md) | `arethesis/components/markdown-editor` | A Markdown editor around a `<textarea>`, and the Markdown renderer |

## What every element shares

- **Light DOM.** Elements render their parts as ordinary children with `ar-` class names, such as `.ar-dialog__heading`. Style them from your own CSS.
- **Events.** Elements fire bubbling `CustomEvent`s with namespaced names, such as `tabs:change` or `calendar:select`. Listen with `addEventListener`, or with the element's `on(event, handler)`, which passes the `detail` first and returns a function that stops listening:

  ```ts
  const off = tabs.on('tabs:change', ({ index }) => console.log(index));
  ```

- **Form controls.** `<a-combobox>`, `<a-calendar>` and `<a-tree>` are form-associated: they submit under their `name` in a native `<form>` or `<a-form>`, and `required`, `disabled`, form reset, `<label for>`, `checkValidity()` and `setCustomValidity()` work as they do on an `<input>`.
- **Configuration.** Elements that need more than attributes have a `configure(config)` method. You can call it before or after the element is connected.
- **Accessibility.** Each element follows its WAI-ARIA pattern, supports the keyboard fully, and announces changes to screen readers. Each page lists the keys.
