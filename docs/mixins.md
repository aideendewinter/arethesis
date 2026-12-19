# Mixins

Mixins add behavior to elements you already have: dragging, inline editing, keyboard navigation, menus, tooltips. Each one is a function that takes an element and options, wires up listeners and ARIA attributes, and returns an instance you can control or destroy. Apply them in code or declaratively:

```ts
import { applyMixin, removeMixin } from 'arethesis';
const instance = applyMixin(element, 'tooltip', { content: 'Saves your work', placement: 'bottom' });
removeMixin(element, 'tooltip');
```

```html
<button data-mixin="tooltip" data-tooltip="Saves your work">Save</button>
<table data-mixin="grid-navigation" data-mixin-grid-navigation-tab-behavior="cells">…</table>
<div data-mixin="sortable" data-mixin-sortable='{"group":"board"}'>…</div>
```

`app.init()` applies `data-mixin` declarations and keeps watching the DOM: mixins are applied to elements added later and destroyed when elements are removed. Options are read from `data-mixin-<name>-<option>` (kebab-case, so `tab-behavior` becomes `tabBehavior`) or a JSON `data-mixin-<name>` attribute. Every mixin also reports what happens through bubbling CustomEvents, so declarative use doesn't need callbacks.

| Mixin | What it does | Events |
| --- | --- | --- |
| `draggable` | Pointer and touch dragging; axis, grid snapping, containment; arrow keys move it | `draggable:start/move/end` |
| `editable` | Click-to-edit (double-click, Enter, F2); validation; rollback on failed save. Select editors save on Enter or a pick from the popup, never on arrow keys | `editable:start/save/cancel/error` |
| `grid-navigation` | Spreadsheet keyboard navigation with a roving tabindex; Tab leaves the grid unless `tabBehavior: 'cells'`. Typing requests an edit; call `preventDefault()` on `grid:edit` if your editor takes the typed character | `grid:navigate`, `grid:edit` |
| `infinite-scroll` | Loads more near the end; pass `loadMore` or a ListView id via `view` | `infinite-scroll:load/loaded/error` |
| `sortable` | Reorder by pointer, touch or keyboard (Space to pick up, arrows, Space to drop), across containers sharing a `group`, with screen-reader announcements. Works in lists, grids and wrapping rows; neighbours slide aside, the item glides into place, and containers auto-scroll. | `sortable:start`, `sortable:move`, `sortable:end` (cancelable: reverts the move) |
| `resizable` | Edge and corner handles (`role="separator"`), keyboard resizing, min/max; works on flex items | `resizable:start/resize/end` |
| `dropdown` | Turns a `<select>` into an accessible, filterable combobox; the select keeps working for forms and bindings | `dropdown:change` |
| `tooltip` | On hover (after a delay), focus and tap; Escape or a tap elsewhere dismisses; linked with `aria-describedby`; flips to stay on screen | none |
| `intent` | Hover, tap and focus as show, commit and cancel, for anything that previews on hover and sticks on tap | `intent:show`, `intent:commit`, `intent:cancel` |
| `selection-menu` | A toolbar next to selected text, which keeps the selection while you use it | `selection-menu:open/select/close` |
| `listbox` | A select-only combobox (APG pattern) in place of `<select>`: arrows move through the options without picking, typing jumps to a match, Enter, Tab or a click picks, Escape closes | `listbox:change`, `listbox:commit`, `listbox:cancel` |
| `context-menu` | Right-click, Shift+F10 or the Menu key; arrow keys, Home/End and typeahead | `context-menu:select` |
| `caret-complete` | Suggestions at the caret of a textarea, for `@mentions` and `:smileys:` | `caret-complete:select`, `caret-complete:error` |

## Imports

| Import path | What you get |
| --- | --- |
| `arethesis` | Everything below, with the built-in mixins already registered for `data-mixin` |
| `arethesis/core` | The registry (`MixinRegistry`, `mixinRegistry`, `registerMixin`, `applyMixin`, `removeMixin`, `initMixins`, `observeMixins`) and the types in `MixinInstance`, `DraggableOptions` and friends. No built-in mixins are registered |
| `arethesis/mixins` | `registerBuiltInMixins`, the registry, every `*Mixin` function, the popup helpers, `placeFloating`, `announce` and all mixin types |
| `arethesis/mixins/<name>` | One mixin module, such as `arethesis/mixins/tooltip` for `tooltipMixin` or `arethesis/mixins/grid-navigation` for `gridNavigationMixin` |

With `arethesis/core`, `data-mixin="tooltip"` does nothing until the mixin is registered. Register all of them, or only the ones you use:

```ts
import { registerBuiltInMixins } from 'arethesis/mixins';
registerBuiltInMixins();

// or, to keep the bundle small:
import { registerMixin } from 'arethesis/core';
import { tooltipMixin } from 'arethesis/mixins/tooltip';
registerMixin('tooltip', tooltipMixin);
```

## Applying mixins

### Declaratively

List one or more mixin names in `data-mixin`, separated by spaces or commas. Give options as attributes named `data-mixin-<mixin>-<option>`:

```html
<div data-mixin="draggable tooltip"
     data-mixin-draggable-axis="x"
     data-mixin-draggable-grid="[20, 20]"
     data-tooltip="Drag me sideways">…</div>
```

Attribute values are parsed:

| Attribute value | Option value |
| --- | --- |
| empty, or `true` | `true` |
| `false` | `false` |
| `null` | `null` |
| a number such as `12` or `-0.5` | that number |
| starts with `[`, `{` or `"` and is valid JSON | the parsed JSON |
| anything else | the string |

You can also put all options in one JSON attribute, `data-mixin-<mixin>`, as long as it starts with `{`. Per-option attributes win over the JSON:

```html
<ul data-mixin="sortable" data-mixin-sortable='{"group": "board", "animation": 120}'>…</ul>
```

Callback options (`onSave`, `loadMore`…) can't be written as attributes. Listen for the mixin's events instead, or apply it in code.

### When declarations are applied

`app.init()` calls `mixinRegistry.observe(document)`: it applies every `data-mixin` in the document, then watches for changes. Elements added later get their mixins, and when an element leaves the document, every mixin on it and its descendants is destroyed. An element that is moved (removed and re-inserted before the observer runs) keeps its mixins.

Change this with the `mixins` option of [`init()`](configuration.md):

```ts
await app.init({ mixins: false });                                  // don't touch data-mixin
await app.init({ mixins: { root: document.querySelector('#app')! } }); // only inside #app
await app.init({ mixins: { observe: false } });                     // apply once, don't watch
```

`app.destroy()` stops the observer. `app.mixins` is the same registry as `mixinRegistry`.

Without `app.init()`, call `initMixins(root)` for a one-off pass or `observeMixins(root)` to keep watching.

### In code

`applyMixin(element, name, options)` applies a registered mixin and returns its instance, or `null` if the name is unknown, it conflicts with a mixin already on the element, or it threw (the error is logged). Applying a mixin that's already on the element returns the existing instance and ignores the new options.

You can also call a mixin function directly. It's applied without the registry, so `removeMixin` won't find it and nothing destroys it for you:

```ts
import { sortableMixin } from 'arethesis/mixins';

const sortable = sortableMixin(list, { group: 'board' });
// later
sortable.destroy();
```

Prefer `applyMixin` when you want the registry's bookkeeping. The element's `data-mixins-applied` attribute lists the mixins the registry applied to it, and removed elements with that attribute are cleaned up by the observer.

Inside a [component](components.md), `this.useMixin(name, options, element)` applies a mixin and destroys it when the component disconnects.

### Instances

Every mixin returns an instance: its `name`, `element`, `options`, a `destroy()` method, and the methods that mixin adds (`open()`, `reset()`…). `destroy()` removes listeners, generated DOM and the classes and attributes the mixin added. Calling it directly also unregisters the instance, so the mixin can be applied to the element again.

Each built-in mixin has its own instance type, such as `TooltipInstance` or `ContextMenuInstance`, and `applyMixin` picks it from the name. So do the options: a misspelled option, or a missing required one, is a type error.

```ts
const menu = applyMixin(row, 'context-menu', { items });   // ContextMenuInstance | null
menu?.open(100, 200);

applyMixin(row, 'tooltip', { contnet: 'Hi' });              // error: no option 'contnet'
const anything = applyMixin(row, someName);                 // MixinInstance | null for other names
```

`mixinRegistry.get(element, name)` is typed the same way. The names and types come from the `BuiltInMixins` interface. Add your own mixins to it to get the same typing (see [Typing your mixin](#typing-your-mixin)).

### Typed events

The mixins' events are added to the DOM's `HTMLElementEventMap` and `DocumentEventMap`, so `addEventListener` knows each `detail`:

```ts
board.addEventListener('sortable:end', e => {
  const { id, to, newIndex } = e.detail;   // SortDetail
});
```

The detail types (`SortDetail`, `DragDetail`, `GridEditDetail`…) are listed in the [API reference](#option-and-detail-types).

## Built-in mixins

### `draggable`

Moves an element with mouse, touch, pen or the arrow keys. The element is moved with a CSS `transform: translate(x, y)`, so it keeps its place in the layout. Offsets build up across drags: a second drag starts where the first ended.

```html
<div class="sticky-note" data-mixin="draggable" data-mixin-draggable-containment="parent">Call Ana</div>
```

```ts
import { draggableMixin } from 'arethesis/mixins';

const note = draggableMixin(card, { handle: '.card__grip', grid: [16, 16], containment: 'parent' });
card.addEventListener('draggable:end', e => savePosition(card.dataset.id, e.detail.x, e.detail.y));
note.reset(); // back to where it started
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `handle` | `string` | the element | Selector for a drag handle inside the element. Pointer drags start only from it |
| `axis` | `'x' \| 'y' \| 'both'` | `'both'` | Constrain movement to one axis |
| `containment` | `'parent' \| 'window' \| string \| HTMLElement` | none | Keep the element inside its parent, the viewport, the first element matching a selector, or an element. Measured when a drag starts |
| `grid` | `[number, number]` | none | Snap the offset to a grid, in px |
| `keyboardStep` | `number` | `10` | Arrow-key step in px. Shift multiplies it by 5 |
| `onStart` | `(detail: DragDetail) => void` | none | Called when a pointer drag starts |
| `onDrag` | `(detail: DragDetail) => void` | none | Called on every pointer move |
| `onEnd` | `(detail: DragDetail) => void` | none | Called when a pointer drag ends, and after each arrow-key move |

Pointer drags don't start from inputs, textareas, selects, buttons or contenteditable content inside the element (unless that element is the handle), so controls inside it keep working.

**Keyboard.** The element gets `tabindex="0"` if it has none. While it has focus, the arrow keys move it by `keyboardStep` (Shift for five times as far). Each key press fires `draggable:end`.

**ARIA and classes.** It sets `aria-roledescription="draggable"` (unless one is set), adds `is-draggable`, and `is-dragging` during a pointer drag. The handle gets `touch-action: none` and a grab cursor.

| Event | Detail | When |
| --- | --- | --- |
| `draggable:start` | `DragDetail` | A pointer drag starts |
| `draggable:move` | `DragDetail` | The pointer moves during a drag |
| `draggable:end` | `DragDetail` | A pointer drag ends, or an arrow key moved it |

`DragDetail` is `{ x, y, dx, dy }`: `x` and `y` are the total offset from the original position, and `dx` and `dy` the offset during this drag (or this key press), all in px.

The instance is a `DraggableInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `position()` | `{ x: number; y: number }` | The current total offset |
| `reset()` | `void` | Move back to the original position. No event fires |

### `editable`

Click-to-edit text. Double-click, Enter or F2 on the element replaces its text with an editor. Enter saves (Ctrl+Enter or Cmd+Enter in a textarea), Escape cancels, and leaving the field saves.

```html
<h2 data-mixin="editable" aria-label="Project name">Q3 roadmap</h2>
```

```ts
import { editableMixin } from 'arethesis/mixins';

editableMixin(cell, {
  type: 'number',
  validate: value => Number(value) >= 0 || 'Must be zero or more',
  onSave: async value => {
    const changes = { estimate: Number(value) };
    await app.optimistic.update('Task', id, changes, () => app.fetch('updateTask', { id, ...changes }));
  },
});
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `'text' \| 'textarea' \| 'number' \| 'date' \| 'email' \| 'url' \| 'select'` | `'text'` | The editor: an `<input>` of that type, a `<textarea>`, or a `<select>` |
| `choices` | `Array<string \| { value: string; label: string }>` | `[]` | Options for `type: 'select'` |
| `placeholder` | `string` | `''` | Placeholder for input editors |
| `validate` | `(value: string) => true \| string \| Promise<true \| string>` | none | Return `true`, or an error message to show. Editing continues until the value is valid |
| `saveOnBlur` | `boolean` | `true` | Save when focus leaves the editor |
| `onSave` | `(value: string, element: HTMLElement) => void \| Promise<void>` | none | Persist the value. If it throws or rejects, the previous text comes back and `editable:error` fires |
| `onCancel` | `(element: HTMLElement) => void` | none | Called when editing is cancelled |
| `label` | `string` | the element's `aria-label`, or `'Edit'` | Accessible label for the editor |

**Saving, step by step.** If the value is unchanged, editing just ends. Otherwise `validate` runs; an error message is shown below the editor and editing continues. Then `editable:save` fires: call `preventDefault()` to reject the value and restore the old text. The element shows the new text at once, and `onSave` runs with the `is-saving` class on the element.

**Select editors.** Arrow keys and typing on a closed `<select>` change its value on some platforms. That's browsing, not choosing: only Enter or a pick from the popup saves.

**ARIA and classes.** The element gets `tabindex="0"` if it has none, `aria-roledescription="editable"`, and the `is-editable` class; `is-editing` while editing. The editor has class `editable-input`. A validation error is shown in a `.editable-error` element with `role="alert"`, linked from the editor with `aria-describedby`, and the editor gets `aria-invalid="true"`. Keys pressed in the editor don't bubble past it.

| Event | Detail | When |
| --- | --- | --- |
| `editable:start` | `{ value }` | Editing starts; `value` is the current text |
| `editable:save` | `{ value, previous }` | A changed, valid value is about to be saved. Cancelable |
| `editable:cancel` | `{}` | Escape cancelled editing |
| `editable:error` | `{ error, value }` | `onSave` threw or rejected; the previous text is back. `error` is an `Error` (anything else is wrapped, with the original as `cause`) |

The instance is an `EditableInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `start()` | `void` | Start editing |
| `save()` | `Promise<void>` | Save the current value, as Enter does |
| `cancel()` | `void` | Cancel, as Escape does |
| `isEditing()` | `boolean` | Whether the editor is open |

### `grid-navigation`

Spreadsheet-style keyboard navigation for a table or grid, with a roving tabindex: only one cell is in the tab order, and the arrow keys move between cells. It doesn't edit anything itself. It asks for an edit with `grid:edit`, and you open your editor. The [data table](kit/data-table.md) uses it.

```html
<table data-mixin="grid-navigation">
  <tr><th scope="col">Name</th><th scope="col">Role</th></tr>
  <tr><td>Ana</td><td>Design</td></tr>
  <tr><td>Bo</td><td>Support</td></tr>
</table>
```

```ts
import { gridNavigationMixin } from 'arethesis/mixins';

const grid = gridNavigationMixin(table, { wrap: true });
table.addEventListener('grid:edit', e => {
  const { cell, key } = e.detail;
  const typed = key && key.length === 1 ? key : undefined;
  if (typed) e.preventDefault(); // our editor starts with the typed character
  openEditor(cell, typed);
});
grid.focusCell(0, 0);
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `cellSelector` | `string` | `'[data-cell], td, th[scope="col"], [role="gridcell"]'` | Selector for cells |
| `rowSelector` | `string` | `'[data-row], tr, [role="row"]'` | Selector for rows. Rows with no cells are skipped |
| `wrap` | `boolean` | `false` | Arrow keys wrap: past the end of a row to the next row, and from the last row to the first |
| `tabBehavior` | `'exit' \| 'cells'` | `'exit'` | `'exit'`: Tab leaves the grid. `'cells'`: Tab and Shift+Tab move between cells, and leave the grid at its edges |
| `pageSize` | `number` | `10` | Rows moved by Page Up and Page Down |
| `onNavigate` | `(cell: HTMLElement, direction: GridDirection) => void` | none | Called when the mixin moves focus to a cell, with how it got there (the same values as `grid:navigate`) |
| `onEdit` | `(cell: HTMLElement, key?: string) => void` | none | Called when editing is requested |

**Keyboard.**

| Key | Action |
| --- | --- |
| Arrow keys | Move one cell |
| Page Up, Page Down | Move `pageSize` rows |
| Home, End | First or last cell of the row |
| Ctrl+Home, Ctrl+End (Cmd on macOS) | First or last cell of the grid |
| Tab, Shift+Tab | Leave the grid, or move between cells with `tabBehavior: 'cells'` |
| Enter, F2 | Request an edit (`grid:edit` with `key` `'Enter'` or `'F2'`) |
| A printable character | Request an edit with that character as `key`. Call `preventDefault()` on `grid:edit` if your editor took the character; otherwise the browser types it into whatever has focus |
| IME composition | Request an edit with `key: ''`, and let the composition reach the editor |

Keys pressed inside inputs, textareas, selects and contenteditable content in a cell are left alone. A click on a cell focuses it (but not a click on an input, select, button or link inside it), and a double-click requests an edit with `key: 'dblclick'`.

**ARIA and classes.** A container that isn't a `<table>` and has no `role` gets `role="grid"`. The current cell has `tabindex="0"` and the `is-focused` class; other cells get `tabindex="-1"`. Call `refresh()` after adding or removing rows so new cells join the roving tabindex.

| Event | Detail | When |
| --- | --- | --- |
| `grid:navigate` | `{ cell, row, col, direction }` | The mixin moved focus to a cell. `row` and `col` are 0-based; `direction` is `'up'`, `'down'`, `'left'`, `'right'`, `'home'`, `'end'`, `'first'`, `'last'`, `'click'` or `'api'` |
| `grid:edit` | `{ cell, key }` | Editing was requested. Cancelable: `preventDefault()` means you handled the typed key |

The instance is a `GridNavigationInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `refresh()` | `void` | Re-scan the cells (after rows are added or removed) |
| `focusCell(row, col)` | `void` | Focus a cell by 0-based index; the column is clamped to the row's length |
| `activeCell()` | `HTMLElement \| null` | The cell that has, or last had, focus |

### `infinite-scroll`

Loads more when the end of a list scrolls into view. It appends an invisible sentinel to the element and watches it with an IntersectionObserver.

Page through a [ListView](data.md) with no code, by its id. Give the view an explicit `id` so the markup can name it:

```ts
const people = app.list({ id: 'people', type: 'Person', endpoint: 'listPeople', pageSize: 25 });
await app.listViews.load(people);
```

```html
<ul data-mixin="infinite-scroll" data-mixin-infinite-scroll-view="people">…</ul>
```

Or give it a function:

```ts
import { infiniteScrollMixin } from 'arethesis/mixins';

let cursor: string | null = null;
infiniteScrollMixin(feed, {
  threshold: 600,
  loadMore: async () => {
    const page = await fetchPosts(cursor);
    cursor = page.next;
    feed.append(...page.items.map(renderPost));
  },
  hasMore: () => cursor !== null,
});
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `threshold` | `number` | `300` | Start loading when the end is within this many px |
| `root` | `'self' \| 'viewport' \| string` | auto | What scrolls: the element, the viewport, or the element matching a selector. Auto picks the element if its `overflow` is `auto` or `scroll`, otherwise the viewport |
| `sentinel` | `string` | none | Selector for an existing sentinel inside the element. Without it, a `div.ar-scroll-sentinel` is appended |
| `loadMore` | `() => void` | none | Load the next page. It may return a promise, which is awaited (its value is ignored) |
| `hasMore` | `() => boolean` | the ListView's `hasMore`, or always `true` | Whether more pages exist |
| `view` | `string` | none | Id of a ListView to page through with `app.listViews.loadMore`, instead of `loadMore` |

After each load the sentinel is moved back to the end, and if it's still in view, the next page loads too. Give it a `hasMore`, or use `view`, so it knows when to stop. With neither a `loadMore` nor an existing ListView, nothing loads and no events fire; a `view` created later is picked up the next time the sentinel scrolls into view.

**ARIA and classes.** While loading, the element has `aria-busy="true"` and the `is-loading-more` class. The created sentinel is `aria-hidden`.

| Event | Detail | When |
| --- | --- | --- |
| `infinite-scroll:load` | `{}` | Before loading. Cancelable: `preventDefault()` skips this load |
| `infinite-scroll:loaded` | `{}` | A page loaded |
| `infinite-scroll:error` | `{ error }` | Loading threw or rejected. `error` is an `Error` (anything else is wrapped, with the original as `cause`) |

The instance is an `InfiniteScrollInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `load()` | `Promise<void>` | Load now, unless a load is running or `hasMore()` is false |

### `sortable`

Reorder items by pointer, touch or keyboard, within one container or across containers that share a `group` (the columns of a [kanban board](kit/kanban.md)).

```html
<ul data-mixin="sortable" data-mixin-sortable-group="board" aria-label="To do">
  <li data-id="1">Write the brief</li>
  <li data-id="2">Book the venue</li>
</ul>
<ul data-mixin="sortable" data-mixin-sortable-group="board" aria-label="Done">
  <li data-id="3">Pick a date</li>
</ul>
```

```ts
document.addEventListener('sortable:end', e => {
  const { id, to, newIndex } = e.detail;
  if (!canMove(id, to)) {
    e.preventDefault(); // the item goes back where it came from
    return;
  }
  const changes = { status: to.dataset.status, position: newIndex };
  void app.optimistic.update('Task', id!, changes, () => app.fetch('moveTask', { id, ...changes }));
});
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `string` | every direct child | Selector for sortable items. Only direct children are items |
| `handle` | `string` | the whole item | Selector for a drag handle inside each item. Pointer drags start only from it; keyboard drags work either way |
| `group` | `string` | none | Containers with the same group accept each other's items |
| `direction` | `'vertical' \| 'horizontal'` | auto | Layout direction. Auto: `horizontal` for a flex row, otherwise `vertical` |
| `draggingClass` | `string` | `'is-sorting'` | Class on the item being dragged |
| `placeholderClass` | `string` | `'sortable-placeholder'` | Class on the placeholder that holds the drop position |
| `animation` | `number` | `180` | Duration of the slide and drop animations, in ms. `0` turns them off; they're always off when the user prefers reduced motion |
| `activationDistance` | `number` | `5` | Pixels a mouse or pen must move before a drag starts, so clicks still work |
| `touchDelay` | `number` | `200` | On touch screens, how long to press (ms) before a drag starts, so swiping still scrolls. Moving more than 8 px first cancels it |
| `autoScroll` | `boolean` | `true` | Scroll containers and the page when dragging near their edges |
| `onEnd` | `(detail: SortDetail) => void` | none | Called after an item moved and the move wasn't cancelled |

#### How it drags

The model follows [dnd kit](https://dndkit.com/):

- **Starting a drag:** the pointer must move a few pixels first (`activationDistance`), so clicks still work. On touch screens, a press-and-hold starts the drag (`touchDelay`), so swiping still scrolls. Presses on inputs, buttons, links and contenteditable content inside an item don't start a drag.
- **The item stays where it is in the DOM** while you drag. It's lifted above the page with fixed positioning, but components inside it keep their state, and it isn't clipped by scroll containers. A placeholder (an `li` for list items, otherwise a `div`) holds the spot where it will land, and the `<html>` element gets `is-sorting-active`.
- **The drop position** is the closest item in two dimensions, so grids and wrapping rows behave. The closest container in a `group` wins, even when the pointer is in the gap between containers.
- **Animation:** neighbours slide out of the way, and the item glides into place on drop.
- **Auto-scroll:** scroll containers and the page scroll when you drag near their edges.

#### Keyboard

| Key | Action |
| --- | --- |
| Space, Enter | Pick up the focused item; press again to drop it |
| Up, Down (vertical) or Left, Right (horizontal) | Move the item one place |
| Left, Right (vertical containers) or Up, Down (horizontal containers) | Move it to the previous or next container in the group, at the same index |
| Escape | Cancel: the item goes back where it started |

Every step is announced to screen readers ("Picked up…", "Position 3 of 5", "dropped at position 3 of 5"). Give containers an `aria-label` so a move to another container is announced by name. Only one keyboard drag can be active at a time.

**ARIA and classes.** The container gets `role="list"` (if it has no role) and `is-sortable`. Each item gets `tabindex="0"`, `role="listitem"` (if it has none) and `aria-roledescription="sortable item"`; items added later are prepared too. A keyboard-held item has `aria-grabbed="true"` and the dragging class.

Events fire on the container the drag started from:

| Event | Detail | When |
| --- | --- | --- |
| `sortable:start` | `{ item, from, oldIndex }` | A drag starts |
| `sortable:move` | `{ item, to, index }` | The drop position changed |
| `sortable:end` | `SortDetail` | The item was dropped somewhere new. Cancelable: `preventDefault()` reverts the move. Not fired when it's dropped where it started, or cancelled |

`SortDetail` is `{ item, id, from, to, oldIndex, newIndex }`, where `id` is the item's `data-id` (or `null`) and the indexes count items only.

The instance is a `SortableInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `toArray()` | `string[]` | The `data-id` of each item, in order (`''` for items without one) |

### `resizable`

Adds handles to the edges and corners of an element. Drag a handle, or focus it and use the arrow keys.

```html
<aside class="panel" data-mixin="resizable" data-mixin-resizable-handles='["e"]' data-mixin-resizable-min-width="200">…</aside>
```

```ts
import { resizableMixin } from 'arethesis/mixins';

resizableMixin(panel, { handles: ['s'], minHeight: 120, maxHeight: 600 });
panel.addEventListener('resizable:end', e => localStorage.setItem('panel-height', String(e.detail.height)));
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `handles` | `Array<'n' \| 'e' \| 's' \| 'w' \| 'ne' \| 'nw' \| 'se' \| 'sw'>` | `['e', 's', 'se']` | Edges and corners that get a handle |
| `minWidth` | `number` | `40` | Smallest width, in px |
| `minHeight` | `number` | `24` | Smallest height, in px |
| `maxWidth` | `number` | `Infinity` | Largest width, in px |
| `maxHeight` | `number` | `Infinity` | Largest height, in px |
| `keyboardStep` | `number` | `10` | Arrow-key step in px. Shift multiplies it by 5 |
| `onResize` | `(size: Size) => void` | none | Called with the new size on every change |
| `onEnd` | `(size: Size) => void` | none | Called when a drag ends, and after each arrow-key step |

The size is set with inline `width` and `height`. Handles change the size only: the `n` and `w` handles don't move the element, so use them where the layout anchors the opposite edge (a sidebar on the right of a flex row, say). A statically positioned element becomes `position: relative`, so the handles can sit on its edges.

**Flex items.** Resizing along a flex container's main axis sets `flex: 0 0 auto` on the item, so the size sticks. In a row, the width is also capped at the container's inner width.

**Keyboard.** Focus a handle and the arrow keys move its edge, as a drag would, by `keyboardStep` (Shift for five times as far). Right widens from an east edge and Left from a west edge; Down makes it taller from a south edge and Up from a north edge. An edge handle changes only its own dimension; a corner handle changes both.

**ARIA and classes.** Each handle is a `div.resize-handle.resize-handle--<edge>` with `data-edge`, `tabindex="0"`, `role="separator"`, `aria-orientation`, an `aria-label` ("Resize width", "Resize height" or "Resize size"), `aria-valuemin`, `aria-valuenow`, and `aria-valuemax` when `maxWidth` or `maxHeight` (for that handle's dimension) is finite. The element gets `is-resizable`, and `is-resizing` during a drag.

| Event | Detail | When |
| --- | --- | --- |
| `resizable:start` | `{ width, height }` | A drag on a handle starts |
| `resizable:resize` | `{ width, height }` | The size changed |
| `resizable:end` | `{ width, height }` | A drag ended, or an arrow key changed the size |

The instance is a `ResizableInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `size()` | `Size` (`{ width, height }`) | The current size, rounded to whole px |

### `dropdown`

Turns a native `<select>` into a filterable combobox (the WAI-ARIA combobox pattern with a listbox popup). The select stays in the DOM, visually hidden, so forms and [bindings](binding.md) keep working, and it gets `input` and `change` events as usual. It must be applied to a `<select>`.

```html
<label for="country">Country</label>
<select id="country" name="country" data-mixin="dropdown" data-mixin-dropdown-placeholder="Pick a country">
  <option value="be">Belgium</option>
  <option value="nl">Netherlands</option>
  <option value="lu">Luxembourg</option>
</select>
```

```ts
import { dropdownMixin } from 'arethesis/mixins';

const dropdown = dropdownMixin(select, { emptyText: 'No country by that name' });
select.addEventListener('dropdown:change', e => console.log(e.detail.value, e.detail.label));
select.append(new Option('France', 'fr'));
dropdown.refresh();
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `searchable` | `boolean` | `true` | Filter options as the user types. When `false` the input is read-only |
| `placeholder` | `string` | the select's `placeholder` attribute | Placeholder for the input |
| `emptyText` | `string` | `'No matches'` | Shown when no option matches |
| `onChange` | `(value: string) => void` | none | Called when the user picks a different option |

**Keyboard.**

| Key | Closed | Open |
| --- | --- | --- |
| Down, Up | Open | Move the active option (wraps) |
| Home, End | | First or last option |
| Enter | Open | Pick the active option |
| Escape | | Close, restoring the selected label |
| Tab | | Close and move on |
| Typing | Open and filter | Filter |

A click on the input toggles the list, and a click on an option picks it. Disabled options can't be picked; hidden options aren't listed. Leaving the input closes the list.

**ARIA.** The input has `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-autocomplete` and `aria-activedescendant`. The select's `<label>` is pointed at the input, or the select's `aria-label` is copied. `aria-invalid`, `aria-describedby`, `aria-required` and the `is-invalid` class are mirrored from the select as they change, so [form validation](kit/form.md) shows on the combobox. So is `disabled`: disabling the select disables the input and closes the list. The select gets `aria-hidden="true"` and `tabindex="-1"`.

**Markup.** A `div.dropdown` (with `is-open` while open) is inserted before the select, holding `input.dropdown__input` and `ul.dropdown__list`. Options are `li.dropdown__option` (`is-active` for the active one); the empty message is `li.dropdown__empty`. The list opens as a popup (see [Popups](#popups)).

| Event | Detail | When |
| --- | --- | --- |
| `dropdown:change` | `{ value, label }` | The user picked a different option. Fires on the select, after its `input` and `change` events |

The instance is a `DropdownInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `open()` | `void` | Open the list |
| `close(restore?)` | `void` | Close it. With `restore` (default `true`) the input shows the selected label again |
| `refresh()` | `void` | Re-read the select's options and value, after you change them in code |

The input follows `change` events on the select, so setting `select.value` and dispatching `change` (as bindings do) updates it.

### `tooltip`

A short description on hover, keyboard focus and tap. It's built on [`intent`](#intent): it shows after `delay` on hover, at once on focus, and on a tap; a second tap or a tap elsewhere hides it. Escape and scrolling hide it too.

```html
<button data-mixin="tooltip" data-tooltip="Saves your work" data-mixin-tooltip-placement="bottom">Save</button>
<button title="Delete forever" data-mixin="tooltip">Delete</button>
```

```ts
import { tooltipMixin } from 'arethesis/mixins';

const tip = tooltipMixin(statusIcon, { content: 'Connected', delay: 150 });
// later, when the connection drops:
tip.setContent('Reconnecting…');
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `content` | `string` | `data-tooltip`, then `title` | The text |
| `placement` | `'top' \| 'bottom' \| 'left' \| 'right'` | `'top'` | Preferred side. It flips to the other side when there's no room |
| `delay` | `number` | `300` | Hover time before showing, in ms |

The `title` attribute is removed while the mixin is active, so the browser's own tooltip doesn't show as well, and put back on `destroy()`. With no text, nothing shows. The tooltip element is added to the page (hidden) when the mixin is applied, so the description is available before it's first shown.

**ARIA.** The tooltip is a `div.tooltip` with `role="tooltip"` and a unique id, added to the element's `aria-describedby`. It opens as a `hint` popup (see [Popups](#popups)), so it never closes an open menu, and it's placed inside an open modal `<dialog>` when the element is in one.

Events: none.

The instance is a `TooltipInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `show()` | `void` | Show it now |
| `hide()` | `void` | Hide it |
| `setContent(text)` | `void` | Change the text (updates it if it's showing) |

### `intent`

Tooltips, glosses, link previews and footnotes all need the same judgment about what a pointer, a finger or the keyboard means. `intent` makes it once and reports three events:

```ts
import { intentMixin } from 'arethesis/mixins';

intentMixin(article, { selector: 'dfn' });
article.addEventListener('intent:show', e => preview(e.detail.target));   // hover or focus
article.addEventListener('intent:commit', e => pin(e.detail.target));     // tap, click or Enter
article.addEventListener('intent:cancel', e => unpin(e.detail.target));   // leave, blur, Escape, tap elsewhere
```

```html
<article data-mixin="intent" data-mixin-intent-selector="dfn" data-mixin-intent-delay="200">…</article>
```

| Input | Show | Commit | Cancel |
| --- | --- | --- | --- |
| Mouse, pen | Resting on a target for `delay` (280 ms); once one is shown, the next shows at once | A click (unless `click: false`) | Leaving (after a short `grace`), or a click outside |
| Touch | (none) | A tap; tapping another target moves the commit | Tapping the same target again, or tapping outside |
| Keyboard | Focus | Enter (except on buttons, links and fields) | Blur, Escape |

- **What counts as a tap:** the finger moves less than `tolerance` px, lifts within `longPress` ms, and doesn't scroll the page or select text. Swipes, scrolls, long presses and text selections are ignored. A finger lifting off isn't "leaving".
- **Clicks that aren't commits:** a click that ends a text selection, and the second click of a double click, are ignored. Clicking a committed target again cancels it.
- **One target at a time.** `active()` reports it and whether it's committed. `commit(target)` and `cancel()` change it from code. A committed target stays until it's cancelled: hovering elsewhere doesn't replace it.
- **Callbacks:** use `onShow`, `onCommit` and `onCancel`, with `events: false`, when the events would only be noise.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `selector` | `string` | the host | Targets are the host's descendants matching this selector (delegated, so targets added later work) |
| `ranges` | `Iterable<Range> \| (() => Iterable<Range>)` | none | Text ranges as targets, instead of elements. See below |
| `keyboard` | `boolean` | `true` | With `ranges`: make the host focusable, with arrow keys, Home and End moving between ranges |
| `delay` | `number` | `280` | Hover time before showing, in ms |
| `grace` | `number` | `150` | How long a shown target survives the pointer leaving, in ms, so moving to the next one is instant |
| `tolerance` | `number` | `10` | How far a finger may move and still tap, in px |
| `longPress` | `number` | `500` | A press longer than this (ms) isn't a tap |
| `click` | `boolean` | `true` | Mouse clicks commit |
| `events` | `boolean` | `true` | Dispatch the `intent:*` events. The callbacks run either way |
| `onShow` | `(target, via: IntentVia) => void` | none | A target was shown |
| `onCommit` | `(target, via: IntentVia) => void` | none | A target was committed |
| `onCancel` | `(target, reason: IntentCancelReason) => void` | none | The active target was cancelled |

| Event | Detail | When |
| --- | --- | --- |
| `intent:show` | `{ target, via }` | A target was shown. `via` is `'hover'` or `'focus'` |
| `intent:commit` | `{ target, via }` | A target was committed. `via` is `'click'`, `'tap'` or `'key'` |
| `intent:cancel` | `{ target, reason }` | The active target was cancelled. `reason` is `'leave'`, `'blur'`, `'moved'` (another target took over), `'toggle'` (the committed target was clicked or tapped again), `'outside'`, `'escape'` or `'api'` |

The instance is an `IntentInstance` (`IntentInstance<Range>` with `ranges`):

| Instance method | Returns | Description |
| --- | --- | --- |
| `active()` | `{ target, committed } \| null` | The active target, and whether it's committed |
| `commit(target)` | `void` | Commit a target from code (reported with `via: 'key'`) |
| `cancel()` | `void` | Cancel the active target (reported with `reason: 'api'`) |

#### Words as targets, without spans

Pass `ranges` instead of `selector` and the targets are text Ranges, so a reader can respond to words without wrapping each one in an element:

```ts
import { intentMixin, highlighter, wordRanges } from 'arethesis';

const words = wordRanges(passage);
const pointed = highlighter('pointed');
intentMixin(passage, {
  ranges: words,                          // or () => words, if the list changes
  onShow: word => pointed.set([word]),
  onCancel: () => pointed.clear(),
  onCommit: (word, via) => readFrom(words.indexOf(word)),
});
```

- **Finding the word:** the pointer's caret position is found by binary search in the list, then checked against the word's boxes, so the gaps between words aren't targets and a long book stays fast. The list must be in reading order (as `wordRanges` and `findRanges` give it). A function is called on every pointer move, so return a list you keep.
- **The same word:** ranges with the same boundaries count as the same target, so recomputing the list doesn't break a hover or a commit.
- **Keyboard:** the host becomes focusable (unless it already is, or `keyboard: false`). While it has focus, the arrow keys, Home and End move from range to range (reversed in right-to-left text), showing each; Enter commits; once committed, the arrows move the commit. Screen readers read the text itself, so give them what the hover adds another way too.
- **Showing it:** a Range can't be styled, so highlight it with `highlighter`, and anchor a popup to `() => range.getBoundingClientRect()`.
- Events and callbacks get the Range as `target`, and in TypeScript the callbacks are typed for it.

See [text and input](text-and-input.md) for `wordRanges`, `findRanges` and `highlighter`.

### `selection-menu`

A small toolbar beside selected text: Highlight, Note, Copy, Define.

```ts
import { selectionMenuMixin } from 'arethesis/mixins';

selectionMenuMixin(article, {
  items: (range, text) => [
    { label: 'Highlight', action: 'highlight', icon: '✎' },
    { label: 'Define', action: 'define', disabled: text.includes(' ') },
  ],
});
article.addEventListener('selection-menu:select', e => {
  const { action, range, text } = e.detail;
});
```

```html
<article data-mixin="selection-menu"
         data-mixin-selection-menu-items='[{"label": "Highlight", "action": "highlight"}, {"label": "Note", "action": "note"}]'>…</article>
```

- **When it appears:** for a selection inside the element, but not in a form field, and at least `minLength` characters long (trimmed). It sits at the end the selection grows from, and follows the selection as it changes. With a coarse pointer it goes below the selection, out of the way of the system's own menu. If no item is enabled, it doesn't appear.
- **Keeping the selection:** pressing its buttons doesn't clear the selection, and the selection is put back before `selection-menu:select` fires. After an action, or after Escape, the same selection doesn't reopen it.
- **Keyboard:** while text is selected, Shift+F10 or the Menu key moves into it, ahead of a `context-menu` on the same element. It's a `toolbar` with a roving tabindex, so the arrow keys, Home and End move between its buttons. Escape or Tab goes back to the text with the selection intact. Escape while focus is still in the text closes it. Screen readers are told it's available ("Selection actions available, Shift+F10"), once per selection.
- **Your own content:** `render(menu, range, text)` fills the toolbar yourself; buttons with `data-action` are its items.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `SelectionMenuItem[] \| ((range: Range, text: string) => SelectionMenuItem[])` | `[]` | The buttons, or a function of the selection that returns them |
| `render` | `(menu: HTMLElement, range: Range, text: string) => void` | none | Fill the toolbar yourself instead of `items` |
| `placement` | `'top' \| 'bottom'` | `'top'`, or `'bottom'` with a coarse pointer | Side of the selection |
| `minLength` | `number` | `1` | Fewest characters (trimmed) that open it |
| `label` | `string` | `'Selection actions'` | The toolbar's accessible name |
| `announce` | `boolean` | `true` | Tell screen readers when it appears |
| `onSelect` | `(action: string, range: Range, text: string) => void` | none | Called when a button is pressed |

A `SelectionMenuItem` is:

| Field | Type | Description |
| --- | --- | --- |
| `label` | `string` | The button text, or its accessible name and tooltip with `iconOnly` |
| `action` | `string` | Reported in `selection-menu:select` |
| `icon` | `string` | A short glyph shown before the label (text, not HTML) |
| `iconOnly` | `boolean` | Show only the icon |
| `disabled` | `boolean` | Shown but not clickable |

**Markup.** The toolbar is a `div.ar-selection-menu` with `role="toolbar"`; buttons are `button.ar-selection-menu__item` with `data-action`, and icons are `span.ar-selection-menu__icon`. It opens as a popup (see [Popups](#popups)).

| Event | Detail | When |
| --- | --- | --- |
| `selection-menu:open` | `{ range, text }` | It appeared |
| `selection-menu:select` | `{ action, range, text }` | A button was pressed (after the selection is restored) |
| `selection-menu:close` | `{}` | It closed |

The instance is a `SelectionMenuInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `isOpen()` | `boolean` | Whether it's showing |
| `range()` | `Range \| null` | A copy of the selection it's open for |
| `close()` | `void` | Hide it; it won't reopen for the same selection |
| `focus()` | `void` | Move focus into the toolbar, as Shift+F10 does |

**Recipe: quote from a post.** Put one menu on the container of all the posts. The selection's common ancestor tells which post it's in; if that's outside any post, the selection spans several, and there's nothing to quote:

```ts
const postOf = (range: Range) => {
  const node = range.commonAncestorContainer;
  return (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-post]') ?? null;
};

selectionMenuMixin(topic, {
  items: range => [{ label: 'Quote', action: 'quote', disabled: !postOf(range) }],
  onSelect: (_action, range, text) => {
    const { post, author } = postOf(range)!.dataset;
    editor.insertText(`:::quote{post=${post} handle=${author}}\n${text.trim()}\n:::\n\n`);
  },
});
```

With its only button disabled, the menu doesn't appear at all.

### `listbox`

A select-only combobox (the WAI-ARIA APG pattern) in place of a `<select>`, where a native one misbehaves, such as inside a grid cell. Unlike a native select, moving through the options never picks one: arrows move the active option, and Enter, Tab or a click picks it. The element's content is replaced with the selected label.

```ts
import { listboxMixin } from 'arethesis/mixins';

const priority = listboxMixin(button, {
  options: ['Low', 'Medium', { value: 'high', label: 'High' }, { value: 'urgent', label: 'Urgent', disabled: true }],
  value: 'Medium',
  label: 'Priority',
});
button.addEventListener('listbox:change', e => save({ priority: e.detail.value }));
```

```html
<div data-mixin="listbox" aria-label="Size" data-mixin-listbox-options='["S", "M", "L"]' data-mixin-listbox-value="M"></div>
```

`options` is required: without it the mixin throws (applied through the registry, the error is logged and `applyMixin` returns `null`). `destroy()` puts back the element's original content and removes the `tabindex` it added.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `options` | `Array<string \| ListboxOption>` | required | The options. A string is `{ value: string }` |
| `value` | `string` | the first option | The selected value |
| `label` | `string` | the element's `aria-label` | Accessible name of the list |
| `open` | `boolean` | `false` | Open as soon as it's applied |
| `container` | `HTMLElement` | right after the element | Where to put the list element |

A `ListboxOption` is `{ value: string; label?: string; disabled?: boolean }`. `label` defaults to the value; disabled options are skipped by the keyboard and can't be picked.

**Keyboard.**

| Key | Closed | Open |
| --- | --- | --- |
| Down, Up, Enter, Space | Open | Down and Up move the active option; Enter picks it |
| Home, End | Open on the first or last option | First or last option |
| Page Up, Page Down | | Move 10 options |
| Alt+Up | | Pick the active option |
| Tab | | Pick the active option and let focus move on |
| Escape | | Close without changing the value |
| Typing | Open and jump to a match | Jump to the next option starting with what was typed |

A click toggles the list, a click on an option picks it, and hovering an option makes it active. Leaving the element closes the list without picking.

**ARIA.** The element gets `role="combobox"`, `aria-haspopup="listbox"`, `aria-controls`, `aria-expanded`, `aria-activedescendant` while open, and `tabindex="0"` if it has none. The list is a `ul.ar-listbox` with `role="listbox"`; options are `li.ar-listbox__option` with `role="option"`, `aria-selected`, `aria-disabled` and `is-active`. The element gets the `ar-listbox__button` class, and the label is shown in `span.ar-listbox__value`. The list opens as a popup (see [Popups](#popups)).

| Event | Detail | When |
| --- | --- | --- |
| `listbox:change` | `{ value }` | A different value was picked |
| `listbox:commit` | `{ value, key, shiftKey }` | A value was picked, changed or not. `key` is `'Enter'` (also for Alt+Up), `'Tab'` or `'click'` |
| `listbox:cancel` | `{}` | Escape closed the list |

The instance is a `ListboxInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `open()` | `void` | Open the list |
| `close()` | `void` | Close it without picking |
| `isOpen()` | `boolean` | Whether it's open |
| `getValue()` | `string` | The selected value |
| `getActiveValue()` | `string \| undefined` | The active (highlighted) option's value |
| `setValue(value)` | `void` | Select a value. No events fire |

### `context-menu`

A menu on right-click, Shift+F10 or the Menu key, with arrow keys, Home/End and typeahead.

```ts
import { contextMenuMixin } from 'arethesis/mixins';

contextMenuMixin(table, {
  target: 'tr[data-id]',
  items: [
    { label: 'Open', action: 'open', shortcut: 'Enter' },
    { label: 'Duplicate', action: 'duplicate' },
    { separator: true },
    { label: 'Delete', action: 'delete', danger: true },
  ],
});
table.addEventListener('context-menu:select', e => {
  const id = e.detail.target.dataset.id;
  if (e.detail.action === 'delete') void app.optimistic.delete('Task', id!, () => app.fetch('deleteTask', { id }));
});
```

```html
<li data-mixin="context-menu"
    data-mixin-context-menu-items='[{"label": "Rename", "action": "rename"}, {"label": "Delete", "action": "delete", "danger": true}]'>Report.pdf</li>
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `ContextMenuItem[]` | `[]` | The menu entries |
| `target` | `string` | the host | Selector for elements inside the host that open the menu. Right-clicks elsewhere get the browser's menu |
| `onSelect` | `(action: string, target: HTMLElement) => void` | none | Called with the action and the element the menu was opened on |

A `ContextMenuItem` is:

| Field | Type | Description |
| --- | --- | --- |
| `label` | `string` | The text shown |
| `action` | `string` | Reported in `context-menu:select`. Defaults to the label |
| `shortcut` | `string` | A shortcut shown beside the label, in a `<kbd>`. Display only |
| `disabled` | `boolean` | Shown but not selectable, and skipped by the keyboard |
| `danger` | `boolean` | Styled as destructive (the `is-danger` class) |
| `separator` | `boolean` | A separator instead of an item |

**Keyboard.** The menu opens at the pointer, or at the focused target's bottom-left corner from the keyboard, and focus moves to the first enabled item. Down and Up move (wrapping), Home and End go to the first and last item, Enter or Space picks, and typing jumps to the first item starting with what you typed. Escape or Tab closes it and returns focus. A press outside the menu, scrolling or resizing the window closes it too. Shift+F10 is ignored if another handler already handled it, so a `selection-menu` on the same element wins while text is selected.

**ARIA.** The host gets `aria-haspopup="menu"`, and `aria-expanded="true"` while the menu is open. The menu is a `div.context-menu` with `role="menu"`; items are `div.context-menu__item` with `role="menuitem"` and `aria-disabled`; separators are `div.context-menu__separator` with `role="separator"`. It opens as a popup (see [Popups](#popups)).

| Event | Detail | When |
| --- | --- | --- |
| `context-menu:select` | `{ action, target }` | An item was picked. `target` is the element the menu was opened on (the host, or the match for `target`) |

The instance is a `ContextMenuInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `open(x, y, target?)` | `void` | Open at viewport coordinates, for `target` (default: the host) |
| `close()` | `void` | Close it and return focus |
| `isOpen()` | `boolean` | Whether it's open |

### `caret-complete`

Suggestions at the caret of a `<textarea>` or text `<input>`, while focus stays in it. It also works on the textarea inside [`<a-markdown-editor>`](kit/markdown-editor.md).

```ts
import { caretCompleteMixin, caretTrigger } from 'arethesis/mixins';

caretCompleteMixin(textarea, {
  triggers: [
    caretTrigger<Member>({
      trigger: '@',
      source: (query, signal) => searchMembers(query, signal),
      render: m => m.handle,
      insert: m => `@${m.handle} `,
    }),
    caretTrigger<Smiley>({
      trigger: ':',
      pattern: /:([a-z0-9_+-]{2,})$/,
      source: smileys,
      match: s => s.name,
      render: s => `${s.emoji} ${s.name}`,
      insert: s => s.emoji,
    }),
  ],
});
```

`caretTrigger<T>()` returns its argument as it is; it's there to type the callbacks.

- **When it opens:** when you type something that matches a trigger's `pattern`, at the start of a word. `me@example.com` and `10:30` don't open it.
- **Lists** are filtered with fuzzy matching, and the letters that match are highlighted.
- **Functions** are called after a pause in typing, and what they return is shown in their order. Until it comes, the last results are narrowed down. The `signal` aborts when a newer search starts.
- **Picking** replaces the trigger and query with what `insert` returns, as an edit you can undo.
- With nothing to suggest, it closes.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `triggers` | `CaretTrigger[]` | required | What to complete |
| `label` | `string` | `'Suggestions'` | The list's accessible name |

A `CaretTrigger<T>` is:

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `string` | required | The character that starts it |
| `source` | `T[] \| ((query: string, signal: AbortSignal) => T[] \| Promise<T[]>)` | required | The suggestions: strings or objects |
| `pattern` | `RegExp` | the trigger, then 1 to 32 letters, digits, `_`, `.`, `+` or `-` | Matched against the line up to the caret. End it with `$`; its first group is the query |
| `render` | `(item: T) => string \| Node` | the item's text | What an option shows. A string is shown as text |
| `match` | `(item: T) => string \| string[]` | what `render` shows, then the item's text | The text to match, for lists |
| `insert` | `(item: T) => string` | the trigger, the item's text and a space | The text to insert |
| `debounce` | `number` | `150` | How long to wait after typing before calling a `source` function, in ms |
| `limit` | `number` | `8` | Most options shown |

An item's text is the string itself, or an object's `label`, `name` or `title`.

**Keyboard**, while it's open. Otherwise every key is the textarea's.

| Key | Action |
| --- | --- |
| Down / Up | Next / previous suggestion, wrapping |
| Enter, Tab | Pick |
| Escape | Close, until the next trigger |

**ARIA.** The field gets `aria-autocomplete="list"`, `aria-busy` while searching, and `aria-controls` and `aria-activedescendant` while open. The list is a `ul.ar-caret-complete` with `role="listbox"`, and the number of suggestions is announced. It opens as a popup (see [Popups](#popups)), so Escape closes it before anything under it.

| Event | Detail | When |
| --- | --- | --- |
| `caret-complete:select` | `{ item, trigger }` | A suggestion was inserted |
| `caret-complete:error` | `{ error, trigger }` | A `source` function failed |

The instance is a `CaretCompleteInstance`:

| Instance method | Returns | Description |
| --- | --- | --- |
| `isOpen()` | `boolean` | Whether the list is showing |
| `close()` | `void` | Close it, and drop a running search |

## Popups

Tooltips, context menus, the selection menu and the `dropdown` and `listbox` lists open as [popovers](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API) where the browser supports them. They render in the top layer, so a scrolling table, a card with `overflow: hidden` or a sticky header can't clip or cover them, and they follow their anchor as the page scrolls. Inside an open modal `<dialog>` they're placed in the dialog, because the rest of the page is inert. Elsewhere they fall back to fixed positioning. Either way, `hidden` reflects whether a popup is open.

Your own floating UI can use the same helper:

```ts
import { attachPopup, popupHost } from 'arethesis/mixins';

popupHost(button).append(panel);
const popup = attachPopup(panel, { anchor: () => button, placement: 'bottom', matchWidth: true });
button.addEventListener('click', () => (popup.isOpen() ? popup.hide() : popup.show()));
```

`attachPopup` doesn't handle dismissal: close it yourself on Escape, an outside click, or whatever suits your UI. While open (except in `hint` mode) it registers as a popup layer, so the shortcut manager knows something is open on top of the page.

## Writing a mixin

A mixin is a function `(element, options) => instance`. Add listeners, set ARIA attributes, and return an instance whose `destroy()` undoes all of it:

```ts
import { registerMixin } from 'arethesis';

registerMixin('autosize', (element: HTMLElement, { max = 400 }: { max?: number }) => {
  const resize = () => {
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, max)}px`;
  };
  element.addEventListener('input', resize);
  resize();
  return {
    name: 'autosize',
    element,
    options: { max },
    resize,
    destroy: () => element.removeEventListener('input', resize),
  };
});
```

The element parameter is an `HTMLElement`: the registry can apply a mixin to any element. Check the element's type inside if your mixin needs a particular kind, as `dropdown` does for `<select>`.

```html
<textarea data-mixin="autosize" data-mixin-autosize-max="600"></textarea>
```

Some habits the built-in mixins follow:

- Use one `AbortController` for every listener, and `abort()` it in `destroy()`.
- Report what happens with bubbling, cancelable CustomEvents named `<mixin>:<event>`, so declarative users don't need callbacks.
- Only set `tabindex` or `role` if the element has none, and remove what you added on destroy.
- Use `announce()` for screen-reader feedback that has no visible focus change, and `attachPopup` for anything floating.

Register a mixin with `{ fn, dependencies, conflicts }` to declare mixins it needs or can't be combined with:

```ts
registerMixin('kanban-card', {
  fn: (element, options) => ({ name: 'kanban-card', element, options, destroy() {} }),
  dependencies: ['tooltip'],   // applied first if missing, with its data-mixin-tooltip-* options
  conflicts: ['draggable'],    // applyMixin returns null if draggable is already on the element
});
```

Registering a name again replaces the definition. Instances already applied keep running.

### Typing your mixin

Give your mixin an options interface and an instance interface that extends `MixinInstance<Options>`. Then add it to `BuiltInMixins` with declaration merging, and `applyMixin` and `mixinRegistry.get` type it by name, like the built-in ones:

```ts
import { applyMixin, registerMixin, type MixinInstance } from 'arethesis';

export interface AutosizeOptions {
  /** Tallest height, in px. @default 400 */
  max?: number;
}

export interface AutosizeInstance extends MixinInstance<AutosizeOptions> {
  /** Fit the height to the content now. */
  resize(): void;
}

declare module 'arethesis' {
  interface BuiltInMixins {
    autosize: { options: AutosizeOptions; instance: AutosizeInstance };
  }
}

export function autosizeMixin(element: HTMLElement, options: AutosizeOptions = {}): AutosizeInstance {
  const { max = 400 } = options;
  const resize = () => {
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, max)}px`;
  };
  element.addEventListener('input', resize);
  resize();
  return { name: 'autosize', element, options, resize, destroy: () => element.removeEventListener('input', resize) };
}

registerMixin('autosize', autosizeMixin);

applyMixin(textarea, 'autosize', { max: 600 })?.resize();
```

Augment the module you import from: `'arethesis'`, `'arethesis/core'` or `'arethesis/mixins'` all re-export the same interface. If your options have a required field, `applyMixin` requires the options argument.

To type your mixin's events too, add them to the DOM's event maps:

```ts
declare global {
  interface HTMLElementEventMap {
    'autosize:resize': CustomEvent<{ height: number }>;
  }
}
```

## API reference

### `registerMixin`

```ts
function registerMixin<O extends object, I extends MixinInstance = MixinInstance<O>>(
  name: string,
  definition: MixinDefinition<O, I> | MixinFunction<O, I>,
): void
```

Registers a mixin on the global registry, so `applyMixin` and `data-mixin` can use it by name. Re-registering a name replaces it. Exported from `arethesis`, `arethesis/core` and `arethesis/mixins`.

| Param | Type | Description |
| --- | --- | --- |
| `name` | `string` | The name used in `data-mixin` and `applyMixin`. Use kebab-case |
| `definition` | `MixinFunction<O, I> \| MixinDefinition<O, I>` | The mixin function, or `{ fn, dependencies, conflicts }`. `O` and `I` are inferred from it |

### `applyMixin`

```ts
// A name in BuiltInMixins: typed options and instance
function applyMixin<N extends keyof BuiltInMixins>(
  element: HTMLElement,
  name: N,
  ...options: MixinOptionsArg<BuiltInMixins[N]['options']>
): BuiltInMixins[N]['instance'] | null

// Any other name
function applyMixin<N extends string, O extends object = JsonObject>(
  element: HTMLElement,
  name: N,
  options?: O,
): MixinInstance<O> | null
```

Applies a registered mixin to an element. Returns the instance, the existing instance if it's already applied (the new options are ignored), or `null` if the name is unknown, a conflicting mixin is applied, or the mixin threw. Problems are logged with `console.error`. Missing dependencies are applied first, with the options the element's attributes declare for them (`{}` if none). Exported from `arethesis`, `arethesis/core` and `arethesis/mixins`.

| Param | Type | Default | Description |
| --- | --- | --- | --- |
| `element` | `HTMLElement` | | The element |
| `name` | `string` | | A registered mixin name |
| `options` | `BuiltInMixins[N]['options']`, or `O` | `{}` | The mixin's options. Required when the mixin's options have a required field (`listbox`) |

### `removeMixin`

```ts
function removeMixin(element: HTMLElement, name: string): boolean
```

Destroys one mixin on an element. Returns `false` if it wasn't applied through the registry. Exported from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### `initMixins`

```ts
function initMixins(root?: ParentNode): void
```

Applies the mixins declared with `data-mixin` on `root` (if it has the attribute) and its descendants, reading options from attributes. Mixins already applied are skipped. `root` defaults to `document`. Exported from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### `observeMixins`

```ts
function observeMixins(root?: Element | Document): () => void
```

Runs `initMixins(root)`, then watches the subtree: added elements get their declared mixins, and removed elements (and their descendants) have every registry-applied mixin destroyed. Returns a function that stops watching. `root` defaults to `document`. `app.init()` calls this for you. Exported from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### `mixinRegistry`

```ts
const mixinRegistry: MixinRegistry
```

The global registry. The functions above are its methods, bound. `app.mixins` is the same object. Exported from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### `MixinRegistry`

```ts
class MixinRegistry {
  register<O extends object, I extends MixinInstance = MixinInstance<O>>(name: string, definition: MixinDefinition<O, I> | MixinFunction<O, I>): void;
  ensure<O extends object, I extends MixinInstance = MixinInstance<O>>(name: string, definition: MixinDefinition<O, I> | MixinFunction<O, I>): this;
  has(name: string): boolean;
  names(): string[];
  apply<N extends keyof BuiltInMixins>(element: HTMLElement, name: N, ...options: MixinOptionsArg<BuiltInMixins[N]['options']>): BuiltInMixins[N]['instance'] | null;
  apply<N extends string, O extends object = JsonObject>(element: HTMLElement, name: N, options?: O): MixinInstance<O> | null;
  get<N extends keyof BuiltInMixins>(element: HTMLElement, name: N): BuiltInMixins[N]['instance'] | undefined;
  get(element: HTMLElement, name: string): MixinInstance | undefined;
  isApplied(element: HTMLElement, name: string): boolean;
  remove(element: HTMLElement, name: string): boolean;
  removeAll(element: HTMLElement): void;
  readOptions(element: Element, name: string): JsonObject;
  init(root?: ParentNode): void;
  observe(root?: Element | Document): () => void;
  disconnectObservers(): void;
}
```

Holds mixin definitions and tracks which mixins are applied to which elements. You normally use the global `mixinRegistry`; create your own only to keep a separate set of names. Exported from `arethesis`, `arethesis/core` and `arethesis/mixins`.

| Method | Description |
| --- | --- |
| `register(name, definition)` | Register a mixin; replaces one with the same name |
| `ensure(name, definition)` | Register it only if the name is free, and return the registry for chaining. Use it in code that applies a built-in mixin, so it works without `registerBuiltInMixins()`: `mixinRegistry.ensure('sortable', sortableMixin).apply(list, 'sortable')` |
| `has(name)` | Whether a mixin is registered under `name` |
| `names()` | Names of all registered mixins |
| `apply(element, name, options)` | Same as `applyMixin` |
| `get(element, name)` | The instance of a mixin on an element, if applied |
| `isApplied(element, name)` | Whether the mixin is applied to the element |
| `remove(element, name)` | Same as `removeMixin` |
| `removeAll(element)` | Destroy every mixin on the element |
| `readOptions(element, name)` | The options declared for a mixin by the element's attributes: the JSON `data-mixin-<name>`, then `data-mixin-<name>-<option>` attributes |
| `init(root)` | Same as `initMixins` |
| `observe(root)` | Same as `observeMixins` |
| `disconnectObservers()` | Stop every observer started by `observe()` |

### `registerBuiltInMixins`

```ts
function registerBuiltInMixins(): void
```

Registers the thirteen built-in mixins under their names (`draggable`, `editable`, `grid-navigation`, `infinite-scroll`, `sortable`, `resizable`, `dropdown`, `tooltip`, `context-menu`, `listbox`, `intent`, `selection-menu`, `caret-complete`). Names already registered are left alone, so calling it twice is safe and your own registrations win. `import 'arethesis'` calls it; with `arethesis/core`, call it yourself. Exported from `arethesis` and `arethesis/mixins`.

### Mixin functions

```ts
function draggableMixin(element: HTMLElement, options?: DraggableOptions): DraggableInstance
function editableMixin(element: HTMLElement, options?: EditableOptions): EditableInstance
function gridNavigationMixin(element: HTMLElement, options?: GridNavigationOptions): GridNavigationInstance
function infiniteScrollMixin(element: HTMLElement, options?: InfiniteScrollOptions): InfiniteScrollInstance
function sortableMixin(element: HTMLElement, options?: SortableOptions): SortableInstance
function resizableMixin(element: HTMLElement, options?: ResizableOptions): ResizableInstance
function dropdownMixin(host: HTMLElement, options?: DropdownOptions): DropdownInstance
function tooltipMixin(element: HTMLElement, options?: TooltipOptions): TooltipInstance
function contextMenuMixin(element: HTMLElement, options?: ContextMenuOptions): ContextMenuInstance
function listboxMixin(element: HTMLElement, config: ListboxOptions): ListboxInstance
function intentMixin(element: HTMLElement, options?: IntentOptions): IntentInstance
function intentMixin(element: HTMLElement, options: IntentOptions<Range> & { ranges: Iterable<Range> | (() => Iterable<Range>) }): IntentInstance<Range>
function selectionMenuMixin(element: HTMLElement, options?: SelectionMenuOptions): SelectionMenuInstance
function caretCompleteMixin(element: HTMLElement, options: CaretCompleteOptions): CaretCompleteInstance
```

Apply a built-in mixin directly, without the registry. Each is described under Built-in mixins above, with its options, events and instance methods. `dropdownMixin` throws if `host` isn't a `<select>`, and `caretCompleteMixin` if `element` isn't a `<textarea>` or `<input>`. Exported from `arethesis`, `arethesis/mixins`, and each from its own `arethesis/mixins/<name>` path.

### `attachPopup`

```ts
function attachPopup(el: HTMLElement, options: PopupOptions): Popup
```

Turns an element into a popup placed next to an anchor. With the Popover API it becomes a `popover` in the top layer; otherwise it's fixed-positioned. It gets the `ar-popup` class and starts hidden. Insert the element into the document (see `popupHost`) before or right after calling `show()`. Exported from `arethesis` and `arethesis/mixins`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `anchor` | `() => Element \| DOMRect` | required | What to place it next to: an element, or a rect such as a pointer position. Called on every reposition |
| `placement` | `'top' \| 'bottom' \| 'left' \| 'right'` | `'bottom'` | Preferred side. It flips when there's no room |
| `gap` | `number` | `8` | Distance from the anchor, in px |
| `mode` | `'manual' \| 'hint'` | `'manual'` | `manual` stays open until hidden. `hint` is for tooltips: it never closes other popups, and isn't registered as a layer |
| `matchWidth` | `boolean` | `false` | Make it at least as wide as the anchor (for lists under an input) |
| `follow` | `boolean` | `true` | Keep it next to the anchor while the page scrolls or resizes |

### `Popup`

```ts
interface Popup {
  show(): void;
  hide(): void;
  isOpen(): boolean;
  reposition(): void;
  destroy(): void;
}
```

| Method | Description |
| --- | --- |
| `show()` | Open it next to its anchor. If it's already open, place it again |
| `hide()` | Close it |
| `isOpen()` | Whether it's open |
| `reposition()` | Place it again, after its content or anchor changed size |
| `destroy()` | Hide it and remove the `popover` attribute, the `ar-popup` class and listeners. The element stays in the document |

Exported as a type from `arethesis` and `arethesis/mixins`.

### `popupHost`

```ts
function popupHost(anchor: Element | null): HTMLElement
```

The element a popup should be appended to: the open modal `<dialog>` containing `anchor`, if any (everything outside it is inert), otherwise `document.body`. Exported from `arethesis` and `arethesis/mixins`.

### `supportsPopover`

```ts
function supportsPopover(): boolean
```

Whether the browser supports the Popover API. Exported from `arethesis` and `arethesis/mixins`.

### `placeFloating`

```ts
function placeFloating(floating: HTMLElement, anchor: DOMRect, placement: Placement, gap?: number): Placement
```

Positions a `fixed` element next to a rect, flips it to the opposite side when it wouldn't fit, and clamps it 4 px inside the viewport. Returns the side it used and writes it to `data-placement`, so CSS can point an arrow the right way. `attachPopup` uses it. Exported from `arethesis` and `arethesis/mixins`.

| Param | Type | Default | Description |
| --- | --- | --- | --- |
| `floating` | `HTMLElement` | | The element to place. Its `position` becomes `fixed` |
| `anchor` | `DOMRect` | | The rect to place it next to, in viewport coordinates |
| `placement` | `Placement` | | The preferred side |
| `gap` | `number` | `8` | Distance from the anchor, in px |

### `announce`

```ts
function announce(message: string): void
```

Reads a message to screen readers through a shared, visually hidden `aria-live="assertive"` region (created on first use). Repeating the same message announces it again. Exported from `arethesis` and `arethesis/mixins`.

```ts
announce('3 rows deleted');
```

### `MixinInstance`

```ts
interface MixinInstance<O = object> {
  name: string;
  element: HTMLElement;
  options: O;
  destroy(): void;
}
```

What every mixin returns. Each mixin's own instance type extends it with that mixin's methods.

| Property | Type | Description |
| --- | --- | --- |
| `name` | `string` | The mixin's name |
| `element` | `HTMLElement` | The element it's applied to |
| `options` | `O` | The options it was applied with |
| `destroy()` | `() => void` | Remove its listeners, generated DOM, classes and attributes |

Exported as a type from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### Instance types

| Type | Methods | Mixin |
| --- | --- | --- |
| `DraggableInstance` | `position(): Point`, `reset()` | [`draggable`](#draggable) |
| `EditableInstance` | `start()`, `save(): Promise<void>`, `cancel()`, `isEditing(): boolean` | [`editable`](#editable) |
| `GridNavigationInstance` | `refresh()`, `focusCell(row, col)`, `activeCell(): HTMLElement \| null` | [`grid-navigation`](#grid-navigation) |
| `InfiniteScrollInstance` | `load(): Promise<void>` | [`infinite-scroll`](#infinite-scroll) |
| `SortableInstance` | `toArray(): string[]` | [`sortable`](#sortable) |
| `ResizableInstance` | `size(): Size` | [`resizable`](#resizable) |
| `DropdownInstance` | `open()`, `close(restore?)`, `refresh()`; `element` is the `HTMLSelectElement` | [`dropdown`](#dropdown) |
| `TooltipInstance` | `show()`, `hide()`, `setContent(text)` | [`tooltip`](#tooltip) |
| `ContextMenuInstance` | `open(x, y, target?)`, `close()`, `isOpen(): boolean` | [`context-menu`](#context-menu) |
| `ListboxInstance` | `open()`, `close()`, `isOpen()`, `getValue(): string`, `getActiveValue(): string \| undefined`, `setValue(value)` | [`listbox`](#listbox) |
| `IntentInstance<T>` | `active()`, `commit(target)`, `cancel()` | [`intent`](#intent) |
| `SelectionMenuInstance` | `isOpen()`, `range(): Range \| null`, `close()`, `focus()` | [`selection-menu`](#selection-menu) |
| `CaretCompleteInstance` | `isOpen(): boolean`, `close()` | [`caret-complete`](#caret-complete) |

Each extends `MixinInstance<ItsOptions>`. Exported as types from `arethesis` and `arethesis/mixins`, and all but `IntentInstance`, `SelectionMenuInstance` and `CaretCompleteInstance` also from `arethesis/core`.

### `BuiltInMixins`

```ts
interface BuiltInMixins {
  draggable: { options: DraggableOptions; instance: DraggableInstance };
  editable: { options: EditableOptions; instance: EditableInstance };
  'grid-navigation': { options: GridNavigationOptions; instance: GridNavigationInstance };
  // …one entry per built-in mixin
}

type BuiltInMixinName = keyof BuiltInMixins;
type MixinOptionsArg<O> = object extends O ? [options?: O] : [options: O];
```

Mixin names mapped to their options and instance types. `applyMixin` and `mixinRegistry.get` use it to type a name's options and instance; `MixinOptionsArg` makes the options argument required when the options have a required field. Add your own entries with declaration merging (see [Typing your mixin](#typing-your-mixin)). Exported as types from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### `MixinFunction`

```ts
type MixinFunction<O extends object = object, I extends MixinInstance = MixinInstance<O>> =
  (element: HTMLElement, options: O) => I
```

A function that adds a behavior to an element. The options parameter is checked the way a method's is (bivariantly), so a mixin typed for its own options fits where a `MixinFunction` with the default options is expected, as in a plugin's `mixins` map. Exported as a type from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### `MixinDefinition`

```ts
interface MixinDefinition<O extends object = object, I extends MixinInstance = MixinInstance<O>> {
  fn: MixinFunction<O, I>;
  dependencies?: string[];
  conflicts?: string[];
}
```

| Field | Type | Description |
| --- | --- | --- |
| `fn` | `MixinFunction<O, I>` | Applies the mixin |
| `dependencies` | `string[]` | Mixins applied first if missing, with the options the element's attributes declare for them |
| `conflicts` | `string[]` | Mixins that can't be on the same element; applying this one returns `null` if one is |

Exported as a type from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### Option and detail types

The options are described with their mixins above. All of these are exported as types from `arethesis` and `arethesis/mixins`; the ones in the first group also from `arethesis/core`.

| Type | Described in |
| --- | --- |
| `DraggableOptions`, `DragDetail` | [`draggable`](#draggable) |
| `EditableOptions` | [`editable`](#editable) |
| `GridNavigationOptions`, `GridDirection` | [`grid-navigation`](#grid-navigation) |
| `InfiniteScrollOptions` | [`infinite-scroll`](#infinite-scroll) |
| `SortableOptions`, `SortDetail` | [`sortable`](#sortable) |
| `ResizableOptions`, `Size` | [`resizable`](#resizable) |
| `DropdownOptions` | [`dropdown`](#dropdown) |
| `TooltipOptions` | [`tooltip`](#tooltip) |
| `ContextMenuOptions`, `ContextMenuItem` | [`context-menu`](#context-menu) |
| `Point` | `{ x: number; y: number }`, a point in px |

Only from `arethesis` and `arethesis/mixins`:

| Type | Described in |
| --- | --- |
| `ListboxOptions`, `ListboxOption` | [`listbox`](#listbox) |
| `IntentOptions` | [`intent`](#intent) |
| `SelectionMenuOptions`, `SelectionMenuItem` | [`selection-menu`](#selection-menu) |
| `CaretCompleteOptions`, `CaretTrigger`, `CaretItem` | [`caret-complete`](#caret-complete) |
| `PopupOptions`, `Popup` | [`attachPopup`](#attachpopup) |

Event details, each the `detail` of one or more events:

| Type | Fields | Events |
| --- | --- | --- |
| `DragDetail` | `x`, `y`, `dx`, `dy` | `draggable:start/move/end` |
| `EditableStartDetail` | `value: string` | `editable:start` |
| `EditableSaveDetail` | `value: string`, `previous: string` | `editable:save` |
| `EditableErrorDetail` | `error: Error`, `value: string` | `editable:error` |
| `GridNavigateDetail` | `cell`, `row`, `col`, `direction: GridDirection` | `grid:navigate` |
| `GridEditDetail` | `cell`, `key?: string` | `grid:edit` |
| `InfiniteScrollErrorDetail` | `error: Error` | `infinite-scroll:error` |
| `SortStartDetail` | `item`, `from`, `oldIndex` | `sortable:start` |
| `SortMoveDetail` | `item`, `to`, `index` | `sortable:move` |
| `SortDetail` | `item`, `id`, `from`, `to`, `oldIndex`, `newIndex` | `sortable:end` |
| `Size` | `width`, `height` | `resizable:start/resize/end` |
| `DropdownChangeDetail` | `value: string`, `label: string` | `dropdown:change` |
| `ContextMenuSelectDetail` | `action: string`, `target: HTMLElement` | `context-menu:select` |
| `ListboxChangeDetail` | `value: string` | `listbox:change` |
| `ListboxCommitDetail` | `value: string`, `key: 'Enter' \| 'Tab' \| 'click'`, `shiftKey: boolean` | `listbox:commit` |
| `IntentDetail<T>` | `target: T`, `via: IntentVia` | `intent:show`, `intent:commit` |
| `IntentCancelDetail<T>` | `target: T`, `reason: IntentCancelReason` | `intent:cancel` |
| `SelectionMenuOpenDetail` | `range: Range`, `text: string` | `selection-menu:open` |
| `SelectionMenuSelectDetail` | `action`, `range`, `text` | `selection-menu:select` |
| `CaretCompleteSelectDetail` | `item: string \| object`, `trigger: string` | `caret-complete:select` |
| `CaretCompleteErrorDetail` | `error: Error`, `trigger: string` | `caret-complete:error` |
| `EmptyDetail` | none | `editable:cancel`, `infinite-scroll:load/loaded`, `listbox:cancel`, `selection-menu:close` |

`error` is always an `Error`: if the callback threw or rejected with something else, it's wrapped in an `Error` whose `message` is its text and whose `cause` is the original value. `IntentDetail` and `IntentCancelDetail` default `T` to `HTMLElement \| Range`; narrow with `instanceof` if you use both kinds of target.

### `MixinEventMap`

```ts
interface MixinEventMap {
  'draggable:start': CustomEvent<DragDetail>;
  // …every event above
}
```

All the built-in mixin events, mapped to their event types. It's merged into the DOM's `HTMLElementEventMap` and `DocumentEventMap`, which is what types `e.detail` in `addEventListener`. Exported as a type from `arethesis`, `arethesis/core` and `arethesis/mixins`.

### `IntentVia`, `IntentCancelReason`, `IntentTarget`

```ts
type IntentVia = 'hover' | 'focus' | 'click' | 'tap' | 'key';
type IntentCancelReason = 'leave' | 'blur' | 'moved' | 'toggle' | 'outside' | 'escape' | 'api';
type IntentTarget = HTMLElement | Range;
```

How a target was shown or committed, why it was cancelled, and what a target can be. See `intent` above. Exported as types from `arethesis` and `arethesis/mixins`.

### `Placement`

```ts
type Placement = 'top' | 'bottom' | 'left' | 'right';
```

A side of an anchor. Exported as a type from `arethesis` and `arethesis/mixins`.
