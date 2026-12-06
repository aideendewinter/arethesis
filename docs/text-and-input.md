# Text, settings and keyboard

Tools for text-heavy apps (readers, editors, documentation, chat). Everything on this page is exported from `arethesis/core` and from the root `arethesis` entry. None of it registers anything until you call it, so the parts you don't use are left out of your bundle.

| Tool | For |
| --- | --- |
| [`html`](#html-escaping-templates) | Building markup from strings, with every value escaped |
| [`definePrefs`](#saved-settings-defineprefs) | Settings that are typed, versioned, saved, and shared between tabs |
| [`highlighter`](#highlights-without-wrapping) | Highlighting ranges of text without changing the page |
| [Text ranges](#text-ranges) | Ranges by character offset, by word, by search match, and under a point |
| [`shortcuts`](#keyboard-shortcuts) | Keyboard shortcuts, with help, palette entries and Escape that closes the right thing |
| [Layers](#escape-in-layers) | A stack of open panels, so Escape closes the top one |
| [`intent`](mixins.md#intent) and [`selection-menu`](mixins.md) | Hover, tap and focus as show, commit and cancel; a toolbar next to selected text |

For HTML from users, URL checks, storage, fuzzy search and dates, see [Utilities](utilities.md).

## `html`: escaping templates

```ts
import { html, setHtml } from 'arethesis';

setHtml(list, html`
  <h3>${title}</h3>
  <ul>${items.map(item => html`<li data-id="${item.id}"><a href="${item.url}">${item.name}</a></li>`)}</ul>
`);
```

- Every value is escaped. Nested `html` results, and arrays of them, stay markup. `null`, `undefined` and `false` render as nothing, so ``${done && html`<b>Done</b>`}`` works.
- Where escaping can't make a value safe, `html` throws instead of guessing: an unquoted attribute (`title=${x}`), a value between attributes (`<p ${x}>`), an event handler (`onclick="${x}"`), and the inside of `<script>` or `<style>`. Values inside `<textarea>` and `<title>` are escaped as text.
- A value at the start of a URL attribute must be a safe URL. Link attributes (`href`, `action`, `formaction`, `xlink:href`, `cite`, `data`, `ping`) allow http(s), `mailto:`, `tel:` and relative URLs. Image attributes (`src`, `poster`, and each entry of `srcset`) allow http(s), `blob:`, raster `data:image/*` and relative URLs. Anything else, like `javascript:` and its disguises, becomes `about:invalid`.
- Templates are scanned once per call site and cached, so a template in a loop costs little.
- `unsafeHtml(trusted)` inserts a string you trust as markup. For HTML from users, use [`sanitizeHtml`](utilities.md#sanitizing-html-and-urls) instead.
- The result is a `SafeHtml`. `setHtml(element, markup)` accepts only that, and `String(markup)` gives you the string.

```ts
html`<a href="${userUrl}">${userName}</a>`;  // href checked, name escaped
html`<img src="${avatar}" alt="">`;          // a javascript: URL becomes about:invalid
html`<button onclick="${handler}">`;          // throws: use addEventListener
html`<p class=${cls}>`;                       // throws: add quotes
```

`escapeHtml(value)` is the escaping on its own, for when you build strings some other way.

## Saved settings: `definePrefs`

```ts
import { definePrefs } from 'arethesis';

export const prefs = definePrefs({
  key: 'reader',
  version: 2,
  defaults: { fontSize: 18, theme: 'system', hints: true, recent: [] as string[] },
  validate: { fontSize: size => size >= 12 && size <= 32 },
  migrate: (old, from) => (from < 2 ? { ...old, fontSize: old.size } : old),
});

prefs.get('fontSize');                 // 18, typed as number
prefs.set('fontSize', 20);
prefs.update({ hints: false, theme: 'dark' });
prefs.reset('hints');
const stop = prefs.on('fontSize', (size, previous) => applySize(size));
prefs.on('*', all => render(all));
```

- **Stored:** everything goes in one JSON entry, `{ v, data }`. Only values that differ from their default are written, so a changed default reaches everyone who never changed that setting. When every value is back at its default, the entry is removed.
- **Read safely:** a stored value of the wrong type (checked against its default), or one that `validate` rejects, reads as the default. Unknown keys are dropped. `set` and `update` throw on unknown keys and invalid values.
- **Types:** the type of each default decides what's accepted: an array, a plain object, a finite number, a string or a boolean. A default of `null` accepts anything.
- **Versions:** when the stored version is older (an entry without one counts as version 0), `migrate` runs once and its result is saved. If `migrate` throws, the stored values are dropped and the defaults apply.
- **Other tabs:** a change in another tab updates this one and fires the listeners. Session storage isn't shared between tabs, so `storage: 'session'` doesn't listen.
- **Copies:** `get` and `all` return copies of objects and arrays, so changing them doesn't change the settings. Call `set` instead.
- **Storage that throws** (private windows, blocked cookies, a full quota) falls back to memory, and `prefs.persistent` is false.
- Pass `storage: 'session'`, or any `Storage` object, to keep the settings somewhere else.

[`safeStorage()` and `watchStorage()`](utilities.md#storage-that-never-throws) are the pieces underneath, for values that don't need the rest.

The theme helpers keep their own keys, because the boot script reads them before the first paint. Call `syncThemeAcrossTabs()` (from `arethesis/components/theme`) and a theme picked in one tab applies in the others. See [Theming](kit/theming.md).

## Highlights without wrapping

```ts
import { highlighter, wordRanges, findRanges } from 'arethesis';

const words = wordRanges(passage);            // the words, as Ranges
const reading = highlighter('reading');
reading.set([words[12]]);                      // highlight the 13th word

const search = highlighter('ar-search');
search.set(findRanges(article, 'logos'));
```

```css
::highlight(reading),
.ar-highlight[data-highlight="reading"] { background-color: var(--ar-accent); color: var(--ar-bg); }
```

`highlighter` uses the [CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API), so the page itself doesn't change. Copying, selecting, find-in-page, reading aloud and screen readers see exactly the text that was there.

Where the API is missing, the text is wrapped in `<mark class="ar-highlight" data-highlight="name">` and unwrapped again on every change, and the highlighted Ranges are moved to match. Style both selectors. `fallback: 'none'` shows nothing instead. `supportsHighlights()` tells you which you'll get, and `highlighter.native` tells you which one you got.

- **One per name.** A second highlighter with the same name replaces the first one's native highlight. `destroy()` clears it and gives the name up.
- **Overlaps:** `priority` decides which highlight is on top where two overlap. `type` can be `spelling-error` or `grammar-error`, for the browser's spelling and grammar styles.
- **Built-in styles:** `theme.css` styles `ar-search` (every match) and `ar-search-current` (the one you're on), including in forced-colors mode.

A find-in-page bar, with the current match styled differently:

```ts
const all = highlighter('ar-search');
const current = highlighter('ar-search-current', { priority: 1 });
let matches: Range[] = [];
let at = 0;

input.addEventListener('input', () => {
  matches = findRanges(article, input.value, { limit: 500 });
  all.set(matches);
  at = 0;
  show();
});

function show() {
  current.set(matches[at] ? [matches[at]] : []);
  matches[at]?.startContainer.parentElement?.scrollIntoView({ block: 'center' });
  count.textContent = matches.length ? `${at + 1} of ${matches.length}` : 'No matches';
}
```

## Text ranges

Ranges to highlight come from these helpers. Offsets count the characters of an element's text nodes in document order (its `textContent`, minus `<script>`, `<style>`, `<template>` and `<noscript>`), so they are stable to save and restore. Words and matches may span inline elements: `<b>Hel</b>lo` is one word.

| Helper | Returns |
| --- | --- |
| `textRange(root, start, end)` | A Range over characters `start` to `end`, clamped to the text; null if there is no text |
| `textOffset(root, node, offset)` | The character offset of a DOM position, or undefined if it isn't in `root` |
| `textOf(root)` | The text these offsets count |
| `wordRanges(root, { locale })` | Every word, using `Intl.Segmenter`. Punctuation and spaces are left out |
| `findRanges(root, query, { caseSensitive, wholeWord, limit })` | Every match of a plain-text query (not a regular expression) |
| `rangeAtPoint(ranges, x, y)` | The range under a viewport point. Highlights don't receive clicks, so this is how a tap finds its word. For hover, tap and keyboard all at once, give the ranges to [`intent`](mixins.md#words-as-targets-without-spans) |
| `caretAt(x, y)` | The DOM position under a viewport point |

Save a reader's place as offsets, and restore it later:

```ts
import { textOffset, textRange } from 'arethesis';

const selection = document.getSelection()!;
const range = selection.getRangeAt(0);
const saved = {
  start: textOffset(chapter, range.startContainer, range.startOffset),
  end: textOffset(chapter, range.endContainer, range.endOffset),
};
localStorage.setItem('bookmark', JSON.stringify(saved));

// Later, after the chapter has rendered again:
const { start, end } = JSON.parse(localStorage.getItem('bookmark')!);
const restored = textRange(chapter, start, end);
if (restored) highlighter('bookmark').set([restored]);
```

Find the word under a tap:

```ts
const words = wordRanges(passage);
passage.addEventListener('click', e => {
  const word = rangeAtPoint(words, e.clientX, e.clientY);
  if (word) define(word.toString());
});
```

## Keyboard shortcuts

```ts
import { shortcuts, renderShortcutHelp, shortcutSource } from 'arethesis';

shortcuts({
  '/': { run: () => search.focus(), label: 'Search', group: 'Find' },
  n: { run: next, label: 'Next match', group: 'Find', when: () => matches.length > 0 },
  'Mod+s': { run: save, label: 'Save' },
  '?': { run: showHelp, label: 'Keyboard shortcuts' },
  Escape: closeReader,
});
```

- **Keys.** A printable key matches the character typed, so `'?'` works on every keyboard layout (it isn't `Shift+/`). Letters take Shift explicitly (`'Shift+N'`). Named keys use their `KeyboardEvent.key` names (`Escape`, `ArrowUp`, `F1`, `Enter`). These short names work too: `Esc`, `Space`, `Spacebar`, `Del`, `Up`, `Down`, `Left`, `Right`, `Plus` and `Return`. Write a plus key as `'Mod++'` or `'Mod+Plus'`.
- **Modifiers** must match exactly. They are `Ctrl` (or `Control`), `Alt` (or `Option`), `Shift`, `Meta` (or `Cmd`, `Command`), and `Mod`, which is ⌘ on Apple devices and Ctrl elsewhere. An unknown modifier throws.
- **Alt on a Mac** types a different character, so `'Alt+n'` also matches by the key's position.
- **Typing is safe.** Shortcuts without Ctrl, Alt or Mod don't fire while focus is in a text field, a textarea, a select, an editable element or a form-associated custom element. `allowInInput: true` overrides this. Checkboxes, radios, buttons and range inputs don't count as text fields.
- **Options per binding:**
  - `when` switches a binding off conditionally. A disabled binding lets the key reach older ones.
  - `repeat: true` fires on key repeat.
  - A `run` that returns `false` leaves the key's default action alone. Otherwise the default is prevented.
  - Key presses during IME composition, or already handled (`defaultPrevented`), are ignored.
- **Lifetime.** `shortcuts()` returns a function that removes them. `scope: element` limits them to key presses inside it. In a component, pass its signal so they last while it's connected: `shortcuts(map, { signal: this.signal })` in `onConnected`. Newer registrations win over older ones.

```ts
class Reader extends Component {
  onConnected() {
    shortcuts({
      ArrowRight: { run: () => this.next(), label: 'Next page', group: 'Reading', repeat: true },
      ArrowLeft: { run: () => this.previous(), label: 'Previous page', group: 'Reading', repeat: true },
    }, { scope: this, signal: this.signal });
  }
}
```

### Help and the command palette

Every labelled, currently enabled shortcut is listed. A shortcut without a `label` works but isn't listed.

- `shortcutList()` gives them grouped, in the order the groups first appear (newest registration first).
- `renderShortcutHelp(element)` fills an element with a heading and a `<dl>` per group, with `<kbd>` keys. Pass `{ headingLevel: 2 }` (2 to 6, default 3) to fit your page's outline.
- `palette.addSource(shortcutSource())` adds them to [`<a-command-palette>`](kit/command-palette.md) with their keys as hints.
- `formatShortcut('Mod+Shift+k')` gives "⇧⌘K" on a Mac and "Ctrl+Shift+K" elsewhere. `shortcutKeys()` gives the same as a list, for your own markup.

```ts
helpDialog.addEventListener('open', () => renderShortcutHelp(helpBody, { headingLevel: 2 }));
```

The help markup is a `<section class="ar-shortcuts">` per group:

```html
<section class="ar-shortcuts">
  <h3>Find</h3>
  <dl>
    <div><dt><kbd><kbd>/</kbd></kbd></dt><dd>Search</dd></div>
  </dl>
</section>
```

### Escape, in layers

Escape should close the topmost thing, and only that. Arethesis keeps a stack of what's open:

- **Popups and dialogs** (menus, lists, the selection menu, `<a-dialog>`, the command palette) add themselves while open and close themselves on Escape. While one is on top, Escape is left to it.
- **Your own panels** (a settings sheet, a drawer) register with `pushLayer(element, close)`, which returns a function to call when the panel closes by other means. Escape closes the top one, even from a text field.
- **The `Escape` shortcut** runs only when nothing is open.
- A layer whose element has left the page is skipped.

```ts
import { pushLayer } from 'arethesis';

function openSheet() {
  sheet.hidden = false;
  const release = pushLayer(sheet, closeSheet);
  sheet.addEventListener('close', release, { once: true });
}
```

Tooltips aren't layers: Escape hides them and still reaches whatever is below.

## API reference

All of these are exported from `arethesis` and `arethesis/core`.

### html

```ts
function html(strings: TemplateStringsArray, ...values: HtmlValue[]): SafeHtml
```

A template tag that builds markup, escaping every value for where it appears. Throws an `Error` when a value is somewhere escaping can't make safe (see [above](#html-escaping-templates)).

| Value | Renders as |
| --- | --- |
| `SafeHtml` (from `html` or `unsafeHtml`) | Markup, in text content. In an attribute it's escaped like any string |
| Array | Each item, joined |
| `null`, `undefined`, `false` | Nothing |
| A string, number, bigint or `true` | `String(value)`, escaped |

### HtmlValue

```ts
type HtmlValue = string | number | bigint | boolean | null | undefined | SafeHtml | readonly HtmlValue[]
```

What you can put in an `html` template. Other values, like plain objects or Dates, are a type error: format them into a string first, so you decide what the page shows.

### unsafeHtml

```ts
function unsafeHtml(markup: string): SafeHtml
```

Marks a string you trust as markup, so `html` inserts it as it is. Never pass it anything from users.

### escapeHtml

```ts
function escapeHtml(value: unknown): string
```

`String(value)` with `&`, `<`, `>`, `"` and `'` escaped. Safe in text content and in quoted attributes.

### setHtml

```ts
function setHtml(element: Element, markup: SafeHtml): void
```

Sets `element.innerHTML` from `html` markup. The type only accepts `SafeHtml`, so a plain string is a compile error.

### isSafeHtml

```ts
function isSafeHtml(value: unknown): value is SafeHtml
```

True for markup made by `html` or `unsafeHtml`.

### SafeHtml

```ts
interface SafeHtml {
  toString(): string;
}
```

Markup made by `html` or `unsafeHtml`. It carries a private brand, so you can't make one by hand. `String(markup)` gives the HTML.

### definePrefs

```ts
function definePrefs<D extends object>(options: PrefsOptions<D>): Prefs<D>
```

Defines typed settings saved in one storage entry. Reads them right away. `D` is inferred from `defaults`. Every value is saved as JSON, so each default must be a JSON value: a string, a finite number, a boolean, `null`, an array, or a plain object of these (see [the value types](utilities.md#value-types)).

### PrefsSchema

```ts
type PrefsSchema<D> = { [K in keyof D]: JsonValue | undefined }
```

The shape a set of settings has as JSON: every value a `JsonValue`, or `undefined` for a setting without a default.

### PrefsOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` | required | The storage key |
| `defaults` | `D` | required | Every setting and its default. Each default's type decides which stored values are accepted |
| `version` | `number` | `1` | Bump it when the shape changes, and handle the old shape in `migrate` |
| `migrate` | `(old: JsonObject, fromVersion: number) => JsonObject` | none | Turns data stored under an older version into the current shape. Runs once; the result is saved |
| `validate` | `{ [K in keyof D]?: (value: D[K]) => boolean }` | none | Extra checks per key. A stored value that fails reads as the default; `set` throws |
| `storage` | `'local' \| 'session' \| Storage` | `'local'` | Where to keep them |

### Prefs

| Member | Signature | Description |
| --- | --- | --- |
| `get` | `get(key): D[K]` | The current value (a copy, for objects and arrays) |
| `set` | `set(key, value): void` | Change one setting and save. Throws `Error` on an unknown key, `TypeError` on an invalid value |
| `update` | `update(values: Partial<D>): void` | Change several at once. Listeners fire once per changed key, then `'*'` once |
| `reset` | `reset(key?): void` | Back to the default: one key, or all of them |
| `all` | `all(): D` | Every value, defaults filled in (a copy) |
| `on` | `on(key, (value, previous) => void): () => void` | Listen to one key. Returns a function that stops listening |
| `on` | `on('*', (all) => void): () => void` | Listen to every change |
| `persistent` | `readonly boolean` | False when storage is unavailable and values only last for this page |
| `destroy` | `destroy(): void` | Stop following other tabs and drop the listeners |

Listeners only fire when a value actually changes (compared deeply), whether the change came from this tab or another.

### highlighter

```ts
function highlighter(name: string, options?: HighlighterOptions): Highlighter
```

Creates a named highlight. Style it with `::highlight(name)` and `.ar-highlight[data-highlight="name"]`.

### HighlighterOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `priority` | `number` | `0` | Which highlight wins where two overlap (higher on top). Native only |
| `fallback` | `'mark' \| 'none'` | `'mark'` | Without the Highlight API: wrap the text in `<mark>` elements, or show nothing |
| `type` | `'highlight' \| 'spelling-error' \| 'grammar-error'` | `'highlight'` | The highlight's type, for spelling and grammar styles. Native only |

### Highlighter

| Member | Signature | Description |
| --- | --- | --- |
| `name` | `readonly string` | The name it was created with |
| `native` | `readonly boolean` | True when it uses the Highlight API |
| `ranges` | `readonly Range[]` | The highlighted ranges, in the order they were added (a copy) |
| `set` | `set(ranges: Iterable<Range>): void` | Replace the highlighted ranges |
| `add` | `add(...ranges: Range[]): void` | Highlight more ranges. Ranges already in it are skipped |
| `delete` | `delete(range: Range): void` | Stop highlighting one range |
| `has` | `has(range: Range): boolean` | True if this Range object is highlighted |
| `clear` | `clear(): void` | Remove every range |
| `destroy` | `destroy(): void` | Clear it and give up the name |

### supportsHighlights

```ts
function supportsHighlights(): boolean
```

True when the browser has the CSS Custom Highlight API (`CSS.highlights` and `Highlight`).

### textRange

```ts
function textRange(root: Node, start: number, end: number): Range | null
```

A Range over characters `start` to `end` of `root`'s text. Offsets outside the text are clamped. Returns null if `root` has no text nodes.

### textOf

```ts
function textOf(root: Node): string
```

`root`'s text, as the offsets count it: every text node in document order, skipping `<script>`, `<style>`, `<template>` and `<noscript>`.

### textOffset

```ts
function textOffset(root: Node, node: Node, offset: number): number | undefined
```

The character offset of a DOM position (a `node` and `offset`, as in a Range or Selection) within `root`'s text. For an element position, it's the offset of the first text node at or after it. Returns undefined if the position isn't inside `root`.

### wordRanges

```ts
function wordRanges(root: Node, options?: WordRangeOptions): Range[]
```

The words in `root`, as Ranges in reading order. It uses `Intl.Segmenter`'s word boundaries, which handle languages without spaces. Without `Intl.Segmenter`, a word is a run of letters, digits and marks, joined by apostrophes or hyphens.

### WordRangeOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `locale` | `string` | the document's `lang` | Locale for word boundaries |

### findRanges

```ts
function findRanges(root: Node, query: string, options?: FindOptions): Range[]
```

Every match of the plain-text `query` in `root`'s text, as Ranges. An empty query returns `[]`.

### FindOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `caseSensitive` | `boolean` | `false` | Match case exactly |
| `wholeWord` | `boolean` | `false` | Only matches that aren't part of a longer word |
| `limit` | `number` | `1000` | Stop after this many matches |

### caretAt

```ts
function caretAt(x: number, y: number, doc?: Document): { node: Node; offset: number } | null
```

The DOM position under a viewport point, where a click would put the caret. Uses `caretPositionFromPoint` or `caretRangeFromPoint`. Returns null if neither exists or nothing is there. `doc` defaults to `document`.

### rangeAtPoint

```ts
function rangeAtPoint(ranges: Iterable<Range>, x: number, y: number): Range | null
```

The range under a viewport point, from `ranges`. It checks each range's boxes first, then where the caret would go. A point exactly at a range's end belongs to the next one.

### shortcuts

```ts
function shortcuts(map: ShortcutMap, options?: ShortcutOptions): () => void
```

Registers shortcuts and returns a function that removes them. Throws if a key uses an unknown modifier.

### ShortcutMap

```ts
type ShortcutMap = Record<string, ShortcutBinding | ShortcutBinding['run']>
```

Shortcuts by key. A value can be a full binding or just the function to run.

### ShortcutBinding

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `run` | `(event?: KeyboardEvent) => void \| boolean \| Promise<void>` | required | What the shortcut does. Return `false` to leave the key's default action alone |
| `label` | `string` | none | Shown in help and the command palette. Unlabelled shortcuts aren't listed |
| `group` | `string` | `'General'` | Heading in help and the palette |
| `when` | `() => boolean` | none | The shortcut only fires, and is only listed, while this returns true |
| `allowInInput` | `boolean` | `false` for keys without Ctrl, Alt or Mod; `true` otherwise | Fire while typing in a text field |
| `repeat` | `boolean` | `false` | Fire on key repeat (held down) |

### ShortcutOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `scope` | `Element` | the whole document | Only key presses inside this element |
| `signal` | `AbortSignal` | none | Remove the shortcuts when it aborts (a component's `this.signal`). An already aborted signal removes them at once |

### shortcutList

```ts
function shortcutList(): Array<{ group: string; shortcuts: ShortcutInfo[] }>
```

Every labelled, currently enabled shortcut, grouped. Within a group, the newest registration comes first. A key and label registered twice is listed once.

### ShortcutInfo

| Field | Type | Description |
| --- | --- | --- |
| `keys` | `string` | The key as registered, e.g. `'Mod+s'` |
| `label` | `string` | The binding's label |
| `group` | `string` | The binding's group (`'General'` when it has none) |
| `run` | `ShortcutBinding['run']` | The binding's function |

### shortcutKeys

```ts
function shortcutKeys(keys: string): string[]
```

The parts of a shortcut as shown to people: `['⌘', 'K']` on Apple devices, `['Ctrl', 'K']` elsewhere. Modifiers come first (⌃ ⌥ ⇧ ⌘ on Apple; Ctrl, Alt, Shift, Meta elsewhere). Letters are upper case, arrows are arrows, and `Escape`, `Delete` and the space bar show as Esc, Del and Space.

### formatShortcut

```ts
function formatShortcut(keys: string): string
```

`shortcutKeys` as one string: joined with nothing on Apple devices ("⇧⌘K") and with `+` elsewhere ("Ctrl+Shift+K").

### renderShortcutHelp

```ts
function renderShortcutHelp(element: Element, options?: { headingLevel?: 2 | 3 | 4 | 5 | 6 }): void
```

Replaces `element`'s content with a list of the current shortcuts: a `<section class="ar-shortcuts">` per group, with a heading and a `<dl>`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `headingLevel` | `2 \| 3 \| 4 \| 5 \| 6` | `3` | The level of each group's heading |

### shortcutSource

```ts
function shortcutSource(options?: { id?: string; label?: string; order?: number }): ShortcutPaletteSource
```

The labelled shortcuts as a command palette source. The list is read each time the palette asks, so it follows `when` and registrations that come and go.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | `'shortcuts'` | The source id |
| `label` | `string` | `'Commands'` | The heading the palette shows |
| `order` | `number` | `0` | Sort order among the palette's sources |

### ShortcutPaletteSource

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | The source id |
| `label` | `string` | The heading |
| `order` | `number` | Sort order |
| `commands` | `() => Array<{ id, title, subtitle?, shortcut?, keywords?, run }>` | One command per shortcut: `title` is the label, `subtitle` the group (unless `'General'`), `shortcut` the formatted keys, `keywords` the group |

### isApplePlatform

```ts
function isApplePlatform(): boolean
```

True on macOS, iOS and iPadOS, where `Mod` means ⌘. Uses `navigator.userAgentData.platform` or `navigator.platform`.

### pushLayer

```ts
function pushLayer(element: Element | null, close?: () => void, kind?: LayerKind): () => void
```

Registers an open layer and returns a function that removes it. Call that when the layer closes by other means.

| Param | Type | Default | Description |
| --- | --- | --- | --- |
| `element` | `Element \| null` | required | The layer's element. While it's out of the page, the layer is skipped. `null` always counts as open |
| `close` | `() => void` | none | Called on Escape when this is the top layer (app layers only) |
| `kind` | `LayerKind` | `'app'` | `'app'` for your panels. `'popup'` and `'dialog'` are for components that handle Escape themselves |

### topLayer

```ts
function topLayer(): Layer | null
```

The topmost open layer that's in the page, or null.

### openLayers

```ts
function openLayers(): Layer[]
```

Every open layer that's in the page, bottom first.

### Layer

| Field | Type | Description |
| --- | --- | --- |
| `element` | `Element \| null` | The layer's element |
| `kind` | `LayerKind` | What kind of layer it is |
| `close` | `() => void` | Closes it (app layers; popups and dialogs close themselves) |

### LayerKind

```ts
type LayerKind = 'popup' | 'dialog' | 'app'
```
