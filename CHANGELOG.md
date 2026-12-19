# Changelog

## Unreleased

### Added

- **`<a-markdown-editor>` takes your own parts:**
  - `addCommand()` and `removeCommand()` for toolbar buttons with shortcuts, and `wrapSelection()` and `insertText()` to write them with.
  - `previewRenderer` (with `previewDebounce` and `previewSanitize`) renders the preview your way, such as on the server. Stale renders are aborted, and a failed one leaves the last good preview.
  - `onFiles` takes pasted and dropped files, with placeholders that keep their place while people go on typing. `addFiles()` does the same for a file dialog, and failures fire `editor:error`.
  - A character counter when the textarea has a `maxlength`, which can also be set on the editor.
- **`caret-complete` mixin**: suggestions at the caret of any textarea, for `@mentions` and `:smileys:`.
- **`<a-countdown>`**: the time left until a moment, in the units you choose, with a `countdown:end` event.
- **`<a-pagination>`**: page links that are real links, with a cancelable `pagination:navigate` for client navigation. It can adopt server-rendered links.
- **`<a-diff>`** and `diffText()`: what changed between two texts, by word, line or character.
- **`poll()`**: polling that pauses in hidden tabs, refreshes when they're shown, and backs off after errors.
- `sanitizeHtml` options: `preset: 'ugc'` for posts and comments, `linkRel`, `urlPolicy`, and wildcards such as `data-*` in `allowedAttributes`. `DEFAULT_TAGS` and `DEFAULT_ATTRIBUTES` are exported.
- `confirm({ acknowledge })`: a checkbox that has to be ticked before the confirm button is enabled.
- `RelativeTimeTicker.watchWith()`, to keep an element current with your own function on the shared timer.
- A Forum example, and a recipe for quoting a post with `selection-menu`.

### Changed

- The timer for `relative` times stops while the page is hidden, and only updates the times that are due.
- If you allow `cite`, `poster` or `background` in `sanitizeHtml`, their URLs are now checked like `href` and `src`.
- A textarea with a `maxlength` inside `<a-markdown-editor>` now gets a character counter.

### Fixed

- The toolbar and find bar of `<a-markdown-editor>` work again after the element is moved in the page.
- `replaceRange()` right after typing is its own undo step, instead of joining the typing.

## 0.4.0

### Added

- **The `'submit'` validation trigger.** With `validateOn: ['submit']`, submitting the bound `<form>` (or the form around the bound element) validates every field, sync and async rules alike. An invalid submit is blocked and shows its errors and the summary; a valid one is sent once. Your submit handlers only see valid submits.
- **Typed mixins.** `applyMixin`, `mixinRegistry.get`, `useMixin` and every `*Mixin` function return typed instances (`TooltipInstance`, `ListboxInstance`, `RichTextInstance`…) with typed options, so `instance.open()` needs no cast. Add your own mixins to the `BuiltInMixins` interface by declaration merging. Mixin events are typed too: `addEventListener('sortable:end', e => e.detail)` knows the detail, through `MixinEventMap`.
- **Value types** for data you haven't described: `JsonValue`, `JsonObject` and `JsonPrimitive` for data on the wire, `DataValue` and `DataRecord` for store objects and form values. Every generic in the API defaults to one of them.
- Event detail types for every element and mixin event (`DataTableSaveDetail`, `ComboboxEvents`, `SortMoveDetail`…), typed collaboration messages (`CollabPayloads` and one type per message), `MessageEnvelope`, `RequestBody`, `RawBody`, `ResponseData`, `ListFilters`, `HtmlValue`, `PrefsSchema`, `PluginOptions`, `FormulaNode`, `EvalContext`, the kanban request types, `ResolvedTypeConfig`, `FormValueElement` and `Listener`.
- **Documentation site**: the guides are published with the examples at <https://aideendewinter.github.io/arethesis/docs/>, with search (Ctrl/Cmd+K), and the TypeDoc API reference at `/api/`, organized by import path. New guides: Installation (every package manager and platform, TypeScript, decorators, CDN use), Configuration, Collaboration, Utilities, Theming, and one page per kit element. Every guide ends with a complete API reference, and every public export has TSDoc.
- `CollabSession` `reset` event, fired when local edits had to be discarded (a rejected edit, or a reconnect the server couldn't replay), with the previous local text.
- `CollabManager.closeAll()`, and a `close` event on `CollabSession`. `app.destroy()` now closes the sessions opened through `app.collab`.
- Azure Web PubSub cache messages accept `ids`, like SSE.
- `ValidationEngine.validateFieldSync()` takes `options.async` (`'warn'` by default, `'skip'` or `'pending'`), and `ValidationError` has an optional `pending` flag.
- `<a-command-palette>` fires `palette:error` (`{ source, error }`) when a source's `search()` fails.
- The protected `FormAssociatedComponent.parseFormData(state)` hook, for restoring `FormData` state.
- Exports: the `OptimisticEvents` and `MarkdownCommand` types.

### Changed

- **No more `unknown` in the API.** Return values, properties, callback arguments and event details all have real types: concrete ones where the shape is known, and generics (defaulting to `JsonValue` or `DataRecord`) where you choose it, as in `store.get<Person>()`, `app.fetch<Person>()`, `DataTableConfig<Row>`, `Combobox<T>`, `Tree<T>`, `Calendar<T>`, `KanbanConfig<T>`, `SSEManager.on<T>()` and `WebSocketManager.subscribe<M>()`. `unknown` remains only on parameters that accept any value and check it (`escapeHtml`, `sanitizeUrl`, `deepEqual`, type guards). Data typed with your own `interface`s works everywhere you pass data in.
- Type changes that can need edits in TypeScript code: `MixinInstance` has no index signature (use the mixin's instance type); `CollabMessage` is a union, so check `type` before reading `payload`; `Emitter`, `CollabEvents` and the app's events reject unknown event names; `html` values must be `HtmlValue`s; `definePrefs` migrations take and return a `JsonObject`; combobox search functions return `string`s, options or objects; `ChartRow` series values are `number | string | Date | null | undefined`; casting `StoredObject` data straight to an `interface` needs the generic (`store.get<Person>()`) instead.
- **Formulas follow Excel's precedence:** unary minus binds tighter than `^`, and `^` is left-associative, so `-2^2` is 4 and `2^3^2` is 64. Formulas that relied on the old precedence compute different values.
- A relative `websocket.url` resolves against `http.baseUrl` (or the page when there's none), with `http`/`https` switched to `ws`/`wss`, like the SSE URL and Azure's `negotiateUrl`. The access token is still only sent to trusted origins.
- Error details are always `Error`s: `OptimisticEvent.error`, `editable:error`, `infinite-scroll:error`, and the kit's `*:error` events wrap anything else that was thrown, with the original value as `cause`.
- Real-time: SSE and Azure Web PubSub `upsert` messages are ignored unless `data` is an object; `WebSocketManager.send()` serializes the message when it's called; incoming WebSocket messages with a non-string `channel` are dropped; Azure messages without data have `payload: null`.
- `dropdown:change`'s `label` is always a string.
- `app.destroy()` resets the app: `isInitialized` goes back to `false`, `auth`, `persistence`, `sse`, `ws` and `azurePubSub` become `null`, the HTTP client stops sending the old token, and `init()` can run again on the same instance.
- The rich-text editor fires `rich-text:change` on the element the mixin is applied to (the `<textarea>`, when it's one), not on the generated editor div.
- Registering a plugin with `{ override: true }` runs the replaced plugin's `destroy` hook.
- `<a-command-palette>` runs every source's `search()` at once instead of one after another.
- `deepEqual` only treats JSON-like values as structurally equal: Maps, Files and class instances equal only themselves, a Date equals only a Date, and `{ x: undefined }` no longer equals `{ y: undefined }`. This also stops the binder skipping an update when one File value replaces another.
- The tooltip element that `aria-describedby` points to is in the document (hidden) from the start.

### Fixed

- `batch: true` endpoints called with a `FormData`, `URLSearchParams` or binary body are sent as normal requests. Before, the body went into the JSON batch as `{}`.
- `CollabServer` answers malformed `collab:op` and `collab:annotate` messages with `collab:error` instead of throwing, and rejects operations without an integer revision.
- **Data**
  - Objects of types with `persist: false` are no longer restored from IndexedDB. Copies saved before the type was switched are deleted during `init()`.
  - `store.getAll()` marks objects past their TTL as `stale`, like `get()` and `getByType()`.
  - The result of a custom merge function has `__proto__`, `constructor` and `prototype` keys removed, like the built-in strategies.
  - `ListViewRegistry.load()` without a loader says to call `setLoader()`, not `init()`.
- **HTTP**
  - ListViews from endpoints without cursor pagination no longer report `hasMore` after a full page. Before, `loadMore` refetched the first page.
  - A timeout while the response body is being read throws `HttpError` with `kind: 'timeout'` and is retried, instead of a raw `AbortError`.
  - Concurrent GETs to the same URL are only shared when their headers, `auth` setting and `responseType` also match.
  - Endpoints with `batch: true` honor the `signal` passed to `fetch`, and report failed operations to `http.onError`.
  - `Retry-After` in HTTP-date form is honored, and sets `HttpError.retryAfter`.
- **Components and binding**
  - Binding radio buttons no longer overwrites their `value`: the matching radio is checked, the checked one is read back (or `null`), and the group is validated as one input.
  - Two-way fields with async validators no longer warn on every keystroke, and no longer write back a value the async rule hasn't confirmed.
  - A validator returning `''` counts as valid, and an empty failure message falls back to the validator's default.
  - Live `relative` times added while only older times were watched update on schedule, instead of waiting up to an hour.
  - `data-hydrate` components keep their server-rendered markup while their object is fetched, instead of showing the `loading` template.
  - `showErrorSummary` with a selector that matches nothing no longer adds a new summary on every `validate()`.
  - Multi-select `<a-tree>`, and any `FormAssociatedComponent` whose `serialize()` returns `FormData`, restores its full value on back/forward.
- **Real-time and collaboration**
  - A collaboration session no longer gets stuck in `syncing` when the server rejects an edit. It reloads the server's document (firing `reset`) and carries on.
  - Peers' cursors are placed correctly after reconnecting with unsent edits.
  - `AzurePubSubManager` retries with backoff when the socket can't be created, instead of staying in `connecting`.
  - `CollabServer` ignores messages from clients that haven't joined, instead of keeping a record for them.
- **Mixins**
  - `infinite-scroll` no longer fires `load`/`loaded` over and over when it has nothing to load from.
  - `resizable`: the arrow keys on `w`, `n` and corner handles move the edge the way a drag does, and handles report `aria-valuemax` when a maximum is set.
  - `listbox` throws a clear error when `options` is missing, and `destroy()` restores the element's content and `tabindex`.
  - `sortable`: in horizontal containers, Up and Down move a held item to the previous or next container of its group.
  - `dropdown` follows the `<select>` being disabled or enabled later.
  - Mixin dependencies get the options declared for them in `data-mixin-<dep>-*` attributes.
  - `selection-menu` removes the `tabindex` it added to the host when destroyed.
- **Utilities and plugins**
  - `sanitizeUrl(…, 'image')` no longer rejects raster `data:` images whose data happens to contain "svg". SVG is still rejected, by its declared type.
  - `Emitter.off(event, listener)` removes a listener added with `once`.
  - Escape closes `pushLayer` panels even when no `shortcuts()` are registered.
  - `fuzzyMatch` and `fuzzyFilter` highlight the right characters in text whose length changes when folded (decomposed accents).
  - `deepMerge(target, undefined)` returns `target`.
  - Async validators no longer cancel each other between same-named fields in different forms.
  - Rich text: the list shortcuts only work when the list command is in the toolbar, button tooltips show platform keys (⌘B on a Mac), and `destroy()` restores the host's `aria-label`, `data-placeholder` and `id`.
- **Component kit**
  - `<a-data-table>`: Enter or Space on a sortable header sorts, and focus stays on the header.
  - `<a-sheet>`: Tab and Shift+Tab leave the grid at the end or start of a row instead of trapping focus, and read-only cells can't be changed through the formula bar.
  - `<a-chart>`: `setSeriesVisible()` updates the legend.
  - `<a-list>`: a binding config passed to `bindList()` is applied over the one from its templates.
  - `<a-form>`: an unknown `data-endpoint` emits `submit-error` instead of rejecting `submit()`, and a `data-source` object that wasn't loaded yet fills the form when it arrives.
  - `<a-flex-view>`: reordering and resizing keep working after it's moved in the DOM.
  - `<a-kanban>`: boards without an `id` no longer share heading ids or let cards move between boards.
  - `<a-calendar>` loads a `list` given without `range`, and updates `aria-multiselectable` when `selection` changes.
  - `<a-presence>` no longer collects names forever when `announce` is off, and lets go of its session while out of the page.
  - `<a-command-palette>`: a failing `search()` no longer leaves stale results or an unhandled rejection, and a stale `addSource()` remover leaves a replacement source alone.
  - `<a-tree>`: `*` fires `tree:toggle` for each node it opens, and nested `expanded` keys load the right node when ids overlap across types.
  - `<a-dialog>` follows changes to `modal` and `closedby` after it's built.
  - `MarkdownEditor.redo()` fires `input` with `inputType: 'historyRedo'`.

## 0.3.1

### Added

- `intent` takes text Ranges as targets (`ranges: wordRanges(passage)`), so words respond to hover, tap and the keyboard without being wrapped in spans. The host becomes focusable, and the arrow keys, Home and End move from word to word.
- The Reader example: while following along, tap, click or arrow to a word to read on from there.

### Changed

- `intent` no longer commits on a click that ends a text selection, or on the second click of a double click.

## 0.3.0

### Added

- **`html` template tag**: markup from strings with every value escaped. Nested templates and arrays stay markup, and unsafe URLs become `about:invalid`. It throws where escaping can't help: unquoted attributes, event handlers, and the inside of `<script>` and `<style>`. Also new: `setHtml`, `unsafeHtml` and `escapeHtml`.
- **`definePrefs`**: typed settings with defaults, validation and versioned migrations. They're saved in one storage entry, follow other tabs, and fall back to memory when storage is unavailable. `safeStorage()` and `watchStorage()` are the pieces underneath.
- **`highlighter`**: highlight ranges of text with the CSS Custom Highlight API, without changing the page. Where the API is missing, it wraps them in `<mark>` and unwraps them cleanly.
  - Range helpers: `wordRanges` (via `Intl.Segmenter`), `findRanges`, `textRange`, `textOffset`, `rangeAtPoint` and `caretAt`.
  - `theme.css` styles `ar-search` and `ar-search-current` highlights.
- **`shortcuts`**: keyboard shortcuts that match the typed character (so `?` works on any layout), with `Mod` for ⌘ or Ctrl.
  - They skip text fields unless asked, and accept `when`, `scope` and `signal`.
  - `shortcutList()`, `renderShortcutHelp()` and `shortcutSource()` list them in help and in `<a-command-palette>`.
- **Escape layers**: popups and dialogs register while open, and `pushLayer()` adds your own panels. Escape closes the top layer before an `Escape` shortcut runs.
- **`intent` mixin**: hover, tap and focus as show, commit and cancel events. It has a hover delay, a tap that isn't a swipe, scroll, long press or text selection, a second tap that moves or clears the commit, and keyboard support.
- **`selection-menu` mixin**: a toolbar beside selected text that keeps the selection while you use it, and is reachable with Shift+F10.
- `syncThemeAcrossTabs()`: a theme picked in one tab applies in the others.
- New example: **The Reader**. It has fragments of Heraclitus with search highlights, follow-along reading, glosses on hover or tap, marks from a selection menu, settings saved with `definePrefs`, and listed shortcuts.

### Changed

- Tooltips show on tap on touch screens. A second tap, or a tap elsewhere, hides them. They're built on `intent`.
- A popover that the browser light-dismisses is shown again by the next `show()`, and counts as hidden when the browser closes it.
- `<a-data-table>` uses the shared caret helper to place the cursor where you click.

## 0.2.2

### Fixed

- Choice lists in `<a-data-table>` (and any popup opened before it's added to the page) now appear in browsers with the Popover API. In 0.2.1 they opened invisibly.

## 0.2.1

### Changed

- **Import only what you use.** The package is now one module per source file, and bundlers can tree-shake it. An app that only uses `ObjectStore` bundles about 2 KB gzipped instead of the whole framework.
  - New entry points: `arethesis/core` (lean, nothing registered globally), `arethesis/realtime`, `arethesis/collab`, `arethesis/mixins`, `arethesis/mixins/<name>`, `arethesis/plugins/<name>`, and `arethesis/components/<name>` for a single kit element.
  - `import 'arethesis'` and `import 'arethesis/components'` work as before.
  - With `arethesis/core`, add `import 'arethesis/realtime'` to use the `sse`, `websocket` and `azurePubSub` options, and `import 'arethesis/collab'` for `app.collab`. `import 'arethesis'` includes both.
  - Minified bundles for `<script type="module">` are in `arethesis/cdn/`.
  - CI checks bundle sizes and that partial imports stay small.
- Importing a mixin or plugin module no longer registers it as a side effect. `import 'arethesis'` still registers all the built-ins. With `arethesis/core`, call `registerBuiltInMixins()` from `arethesis/mixins`, or `mixinRegistry.register()` for just the ones you use.

- **Tooltips, context menus and dropdown lists open as popovers** where the browser supports them. A scrolling table or a card with `overflow: hidden` no longer clips them, and lists follow their input as the page scrolls. Inside a modal `<dialog>` they open in the dialog.
- New rows are inserted in one batch.
- `<a-data-table>`'s `aria-rowcount` now counts the header row, and is `-1` while the total is unknown.
- A list's loading, empty and error placeholders are no longer wrapped in a `<div>`, so a loading `<li>` stays a direct child of its `<ul>`.

### Added

- **`<a-presence>`**: avatars for the people in a collaborative session, with readable initials, tooltips, an overflow list, and optional join and leave announcements. The editor example shows it in its toolbar.
- **`<a-calendar>`**: a date grid with the full keyboard pattern, locale-aware weeks, single or range selection, `min`/`max`, events from a ListView whose date filters follow the month, and form submission.
- **`<a-tree>`**: a tree whose branches are ListViews loaded when they're opened. It has the full tree keyboard pattern, single or multiple selection, "Show more" for long branches, and it's a form control when it has a `name`.
- **`<a-dialog>`** and **`confirm()`**: a native `<dialog>` with a heading, a close button, `closedby`, focus management and a promise for its result, plus a ready-made yes-or-no `alertdialog`. `<a-command-palette>` shares its modal handling. The kanban example asks before deleting a card.
- **`<a-tabs>`**: tabs over headings and sections (or your own tab list), with arrow keys, automatic or manual activation, `hidden="until-found"` panels that find-in-page can open, the tab in the URL with `data-hash`, and lazy panels.
- **`<a-toast>`**, `toast()` and `connectToasts()`: notifications in polite and assertive live regions that are in the page from the start. A toast pauses while hovered or focused, and a toast with an action stays until it's used. `connectToasts(app)` shows rolled-back changes and, if you ask, failed requests. The examples use it.
- `app.http.onError(listener)` reports every failed request; several listeners can subscribe.
- **`<a-combobox>`**: a text field with suggestions, from `<option>`s in the markup, a function or an endpoint. It does fuzzy filtering with highlighted matches, debounced searches that ignore stale results, and it's a form control. The signup example has one.
- **`<a-kanban>`**: a board of cards drawn from the store, grouped by a field and sorted by another. Drag with a mouse, finger or keyboard, or move cards from their menu. Moves are optimistic and roll back if the server refuses. It has optional work-in-progress limits, inline add, and delete (with an optional `beforeDelete` check). The kanban example now uses it.
- **Virtualized lists.** `virtualize` on a list binding renders only the items on screen (`'window'`) or lets the browser skip off-screen ones (`'css'`). `<a-data-table>` takes `virtualize: true`, keeps `aria-rowindex` on every row, and keeps the row being edited. `<a-list>` takes a `virtualize` attribute. New `Component` hooks: `onItemPosition`, `onItemRemove`, `pinItem`, `itemIndex` and `revealItem`.
- **`FormAssociatedComponent`**: a base class for components that are form controls. They submit with a native `<form>`, report `validity`, and handle reset, disabled fieldsets and state restore. `DataBinder` and `<a-form>` treat them as controls.
- `highlightMatch()` wraps fuzzy-matched characters in `<mark>`.
- `attachPopup()` (in `arethesis/mixins`): the popover helper behind the mixins, for your own floating UI.
- `mixinRegistry.ensure(name, mixin)` registers a mixin unless the name is taken.

## 0.2.0

### Added

- **Polychrome theme** (`arethesis/components/theme-polychrome.css`): an optional palette in the pigments of painted Greek architecture: Egyptian blue, cinnabar, malachite and ochre on limestone, or terracotta and bone on black glaze in dark mode. It has light, dark and high-contrast variants, its own design tokens (`polychrome.resolver.json`), a boot script (`theme-polychrome-boot.js`) and `themeBootHtml({ palette: 'polychrome' })`.
- New tokens in both themes: `--ar-accent-2` (a secondary accent), `--ar-font-display` and `--ar-font-serif`.
- **`<a-markdown-editor>`**: a Markdown editor around a plain textarea, with syntax highlighting, line numbers, a toolbar, a live sanitized preview, find and replace, list editing, per-user undo and highlighted ranges. It works under `CollabSession`. `renderMarkdown`, `markdownOutline` and the highlighter are exported too.
- **Per-user undo** for collaborative editing (`{ undo: true }`, `UndoManager`): undo reverts only your own edits.
- **Comments on shared documents**: `session.annotate()` and friends. They stay attached to their text as people edit, and the server stores them.
- Remote collaborators' selections are drawn as well as their carets. `TextareaAdapter` fires `collab:apply` when it changes the value.

### Fixed

- `editable` select editors no longer save (and close) on the first arrow key press on Windows and Linux.
- Fast typing to start editing a table cell no longer drops characters, and IME input works.

- **`<a-command-palette>`**: Ctrl/Cmd+K to search commands and data, with fuzzy matching (`fuzzyMatch`, `fuzzyFilter`), grouped sources (static, searched, or from the store with `storeSource`), recents, and a modal dialog that keeps focus.
- **`<a-sheet>`**: a spreadsheet with formulas, a dependency graph that recalculates only what changed and catches cycles, range selection, fill, clipboard compatible with other spreadsheet apps, per-user undo, and highlighted edits from collaborators. The engine (`SheetModel`, `parseFormula`, `shiftFormula`) is exported.
- **`<a-chart>`**: line, area, bar and stacked-bar SVG charts that stream, resize, and are readable by keyboard and screen reader (crosshair tooltip, arrow-key readout, legend toggles, data table). New `--ar-chart-1` … `--ar-chart-6` tokens in both palettes, checked for color-vision deficiency.
- **`listbox` mixin**: an accessible select-only combobox whose arrow keys never pick a value by accident.
- `openCellEditor()`: the spreadsheet-style cell editor behind `<a-data-table>`, for other grids.

### Changed

- **Editing in `<a-data-table>` works like a spreadsheet.** A click edits the cell; moving with the keyboard only selects. Typing replaces the value, after which the arrow keys save and move. Tab saves and moves right, Enter saves (and can move down with `enterMoves: 'down'`), Escape reverts. The editor floats over the cell, so the table no longer shifts, and edits are announced to screen readers. Choice columns use the new `listbox` instead of a native select.
- The examples have a new look in the Polychrome theme, with self-hosted fonts (Cinzel and Gentium Book Plus, SIL OFL) and a new home page.
- Every example has a command palette ("Ask the Oracle", Ctrl/Cmd+K): go to any page, switch themes, find people, cards, sections, cells and poleis.
- New example: **The Agora**, a live threaded discussion ("Is virtue teachable?") with Socrates, Aristotle, Hypatia and others: top-level threads are a ListView with cursor pagination, infinite scroll and server-side sort; votes are optimistic with rollback; replies arrive over SSE; the feed follows the WAI-ARIA feed pattern. The examples' navigation labels are shorter, to fit eight pages.
- New example: **The Treasury of Athens**, a shared spreadsheet of the Delian League's tribute, with a live chart and Pericles as an optional auditor.
- The dashboard example streams a multi-series traffic chart and grouped bars, and its stat cards use `<a-chart>` sparklines.
- The collaborative editor example is now a Markdown studio, with an outline, comments, presence by section, and Socrates as an optional co-author.

## 0.1.5

### Fixed

- `defineComponent`'s `templateId` option is now used. Components render that template on connect, and return to it after loading or binding. Before, they always looked for `#main`, so a template file without one rendered nothing.

## 0.1.4

### Fixed

- Binding a component to another list now replaces its rows. Before, the old rows were forgotten but stayed on the page, and the new list's rows were added after them. `unbind()` now removes a list's rows too.
- A component moved in the DOM keeps its binding (and live rows) instead of silently losing it.
- `CollabSession` keeps its textarea read-only until the document has loaded. Before, anything typed in that moment was silently replaced by the server's copy, which was easy to hit on a slow connection.

## 0.1.3

0.1.2 was tagged but never published; its changes are in this release.

### Changed

- **Smoother drag and drop** (`sortable`), following [dnd kit](https://dndkit.com/)'s approach:
  - **Starting:** a drag starts after a few pixels of movement, or a press-and-hold on touch screens, so clicks, taps and scrolling still work.
  - **The item stays in place in the DOM** while it's lifted, so components inside it keep their state. Dragging a dashboard panel no longer re-renders it.
  - **The drop position** is the item under the pointer, or the nearest one in two dimensions, so grids, wrapping rows and panels of mixed sizes behave. The closest container wins even from the gap between containers.
  - **Animation:** neighbours slide aside instead of jumping, and the item glides into place on drop. There's no animation with reduced motion.
  - **Auto-scroll** near the edges of scroll containers and the page.
  - New options: `animation`, `activationDistance`, `touchDelay`, `autoScroll`. New event: `sortable:move`.

### Fixed

- `<a-flex-view>`: splitters now appear next to a panel as soon as it's dragged into another row.
- `sortable:end` now fires once the dropped item is in its final position, so listeners can measure it.
- Mixins destroyed with `instance.destroy()` are now removed from the registry, so they can be applied to the same element again. Before, `<a-flex-view>` panels could no longer be dragged after "Reset layout".

## 0.1.1

### Added

- **Design tokens.** The theme is now defined as [W3C design tokens](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/) (Design Tokens Format Module 2025.10), with a resolver document for light, dark and high-contrast themes. They're published as `arethesis/tokens/*`, so design tools (such as Tokens Studio) and Style Dictionary can use the same values. `theme.css` is generated from them, and tests keep the two in sync.
- **High-contrast theme.** Follows `prefers-contrast: more`, or `data-contrast="more"` on `<html>`. Every text color meets WCAG AAA contrast (7:1), borders reach 3:1, and focus rings are solid.
- **Flash-free theme switching.**
  - `setTheme()`, `setContrast()`, `getTheme()` and `getContrast()` switch and remember the user's choice.
  - A boot snippet applies a saved choice before the first paint, so the page never flashes the wrong theme: either the drop-in `arethesis/components/theme-boot.js`, or `themeBootHtml()` for servers.

### Changed

- The release workflow is safe to re-run: it skips versions already on npm and releases that already exist.

## 0.1.0

The first public release.

### Highlights

- **Component kit** (`arethesis/components`): `<a-data-table>`, `<a-flex-view>`, `<a-list>`, `<a-form>` and a themeable light/dark stylesheet.
- **Collaborative editing**: a convergent OT implementation (`TextOperation`, `OTClient`), a reference `CollabServer`, and `CollabSession` with presence, live cursors and offline edits.
- **Endpoints**: named endpoints with path params, response mapping with nested normalization, cursor pagination, cache modes (`cache-first`, `swr`) and batching.
- **List views** that load, page, sort, filter and refetch themselves.
- **Components** bind to lists with keyed reconciliation, loading/empty/error templates, infinite scroll, events and declarative islands (`data-source`, `data-list`, `data-hydrate`).
- **Nine mixins**: `draggable`, `editable`, `grid-navigation`, `infinite-scroll`, `sortable`, `resizable`, `dropdown`, `tooltip`, `context-menu`. All are keyboard accessible and emit events for declarative use.
- **Plugins**: a dependency-free `rich-text` editor, `date-utils` and `async-validators`, loadable by name.
- **Auth**: token storage options, 401 refresh-and-retry, cross-tab sync.
- **Persistence**: on by default, batched writes, `maxAge`, graceful fallback.

### Security

- Bearer tokens are only sent to trusted origins.
- Link and image URLs are sanitized; `html` bindings are sanitized by default.
- Merges and mappings are protected against prototype pollution.
- Logout clears cached data from memory and IndexedDB.
- Azure Web PubSub cache invalidation only honors server messages.

### Reliability

- Concurrent optimistic updates never undo each other (field-level rollback).
- Empty responses are handled cleanly, and POST/PATCH are never retried unless you opt in.
- A network blip during token refresh never logs the user out.
- Dates are parsed and formatted in local time everywhere.
- The OT engine is property-tested to converge for concurrent edits.
- Keyboard focus is never trapped by grid navigation.
