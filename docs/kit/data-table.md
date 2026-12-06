# Data table

`<a-data-table>` shows a [ListView](../data.md) as an accessible grid. It has sticky headers, sorting, resizable columns, infinite scroll, optional virtualization, and spreadsheet-style inline editing with validation and optimistic saves.

```ts
import 'arethesis/components/data-table';
```

## Getting started

Put the element on the page, then configure it with columns and a list:

```html
<a-data-table id="people"></a-data-table>
```

```ts
const table = document.querySelector('#people');

table.configure({
  caption: 'People',
  list: { type: 'Person', endpoint: 'listPeople', pageSize: 50 },
  columns: [
    { field: 'name', label: 'Name', sortable: true, editable: { validation: { rules: [{ type: 'required' }] } } },
    { field: 'role', label: 'Role', displayType: 'badge' },
    { field: 'salary', label: 'Salary', displayType: 'currency', align: 'end', editable: { type: 'number' } },
  ],
  save: { endpoint: 'updatePerson' },
});

table.on('row-select', ({ id }) => showPerson(id));
```

`list` is a ListView config (the table creates or reuses the view) or a ListView you already have. The rows come from the store, so a change made anywhere (an SSE update, another component, an optimistic edit) shows up in the table.

Each column binds one field. `displayType` and `bind` take the same options as a field in a [binding config](../binding.md), such as `format`, `currency` or `locale`:

```ts
{ field: 'joined', label: 'Joined', displayType: 'date', bind: { format: 'MMM D, YYYY' } }
```

## Sorting and filtering

A column with `sortable: true` gets a sort button in its header. Clicking it, or pressing Enter or Space on the header, sorts by that column ascending, and doing it again toggles the direction. Focus stays on the header. The header carries `aria-sort`, and an arrow shows the current direction.

From code, change the sort or filters. Both reload the list from the first page:

```ts
await table.setFilters({ team: 'core' });
await table.setSort([{ field: 'name', direction: 'desc' }]);
```

Filters and sort are sent to the list endpoint as query parameters. See [Data](../data.md) for how ListViews page and cache.

## Selecting rows

Clicking a row, or pressing Space in one of its cells, selects it. The row gets `aria-selected="true"`, `table.selected` holds its id, and the table emits `row-select`:

```ts
table.on('row-select', ({ id }) => detail.bind({ type: 'Person', id }));
```

## Editing

Mark a column `editable` to edit it in place. Editing works like a spreadsheet, and the editor floats over the cell, so nothing shifts while you type:

| Action | Result |
| --- | --- |
| Click an editable cell | Edit it, with the caret where you clicked |
| Enter or F2 | Edit, with the caret at the end |
| Type a character | Edit, replacing the value. The arrow keys then save and move (F2 switches them back to moving the caret) |
| Enter (while editing) | Save and stay. With `enterMoves: 'down'`, save and move down; Shift+Enter moves up |
| Tab / Shift+Tab (while editing) | Save and move right / left |
| Escape | Revert and close the editor |
| Click elsewhere | Save |

The editor edits the raw value, not the formatted text: a currency cell shows `$1,234.00` but edits `1234`. Columns with `displayType: 'number'` or `'currency'`, or `editable: { type: 'number' }`, save a `Number`. A `date` column gets a date input.

### Choice columns

For a fixed set of values, use a `select` editor:

```ts
{ field: 'role', label: 'Role', editable: { type: 'select', choices: ['Admin', 'Editor', 'Viewer'] } }
```

A list opens over the cell. The arrow keys move through it without saving, typing jumps to a match, and Enter or a click saves.

### Validation

`editable.validation` takes the same rules as form validation (see [binding](../binding.md)). The rules run with the row's data, so cross-field and async validators work:

```ts
{
  field: 'email',
  label: 'Email',
  editable: { type: 'email', validation: { rules: [{ type: 'required' }, { type: 'email' }] } },
}
```

An invalid value keeps the editor open, with the message in a bubble under it. The input gets `aria-invalid` and `aria-describedby`, and the message is announced.

### Saving

Edits are applied optimistically: the store (and every view of the object) changes at once. `save` then persists the change:

```ts
// A registered endpoint: PATCH /people/:id with { salary: 5200 }
save: { endpoint: 'updatePerson' },

// Another method
save: { endpoint: 'replacePerson', method: 'PUT' },

// Your own function
save: (id, changes) => api.patch(`/people/${id}`, changes),
```

Name the row type to type `changes`: `table.configure<Person>({ …, save: (id, changes) => … })`, where `changes` is a `Partial<Person>`.

With an endpoint, the request uses `method`, else the endpoint's own method, else `PATCH`. The body is `{ [field]: value }`, and `:id` in the URL is filled with the row id. If the request fails, the change is rolled back, the row gets the `is-error` class for 1.5 seconds, and the table emits `save-error`. Without `save`, edits only change the store.

```ts
table.on('save', ({ id, changes }) => toast('Saved', 'success'));
table.on('save-error', ({ error }) => toast(`Couldn't save: ${error.message}`, 'error'));
```

## Long lists

The table loads the next page as you scroll near the bottom (`threshold`, 400px by default). For very long lists, render only the rows on screen:

```ts
table.configure({ ...config, virtualize: true });
table.configure({ ...config, virtualize: { rowHeight: 40, overscan: 12 } });
```

Rows must be one height. It's measured from the first row; set `rowHeight` if that isn't right. Rows keep their `aria-rowindex`, so a screen reader still says "row 812 of 10,001". The row being edited stays rendered even if it scrolls away.

## Keyboard

The table is an ARIA grid with a roving tabindex. When no cell is being edited:

| Key | Action |
| --- | --- |
| Arrow keys | Move between cells (header cells included) |
| Home / End | First / last cell of the row |
| Ctrl/Cmd+Home / End | First / last cell of the grid |
| Page Up / Page Down | Up / down 10 rows |
| Enter or Space on a sortable header | Sort by that column |
| Space | Select the row |
| Enter, F2, or a character | Start editing (see above) |
| Tab | Leave the grid |

Pressing Enter, F2 or a character on a read-only cell announces that it's read only.

## Accessibility

- A `<table role="grid">` with a caption (visually hidden) and `aria-label` from `caption`, `aria-colindex` on cells and `aria-rowindex` on rows.
- `aria-rowcount` is the total count when the endpoint reports one, otherwise `-1` while more pages may follow.
- Editable cells have `aria-readonly="false"`.
- A polite status region reports "Showing 50 of 1,200", loading, and errors.
- Starting, saving, cancelling and validation errors are announced.

## Styling

| Hook | Use |
| --- | --- |
| `--ar-table-height` | Maximum height of the scroll area. Default `32rem` |
| `.ar-table`, `.ar-table__scroll` | The wrapper and the scroll container |
| `th[data-col]`, `td[data-col]` | Cells, keyed by field. `data-align` is set from `align` |
| `.ar-table__sort`, `.ar-table__sort-icon` | The header sort button and its arrow |
| `tr[aria-selected="true"]` | The selected row |
| `tr.is-error` | A row whose save just failed |
| `.ar-table__empty`, `.ar-table__loading`, `.ar-table__error` | Placeholder rows |
| `.ar-table__status` | The status line |
| `.ar-cell-editor`, `.ar-cell-editor__input`, `.ar-cell-editor__error` | The floating editor, its input, and the error bubble. `.is-invalid` and `data-mode` are set on the editor |

## Building other grids

The cell editor is exported on its own as `openCellEditor()`, for grids you build yourself. `<a-sheet>` uses it too. It needs a positioned container that holds the cell (usually the scroll container):

```ts
import { openCellEditor } from 'arethesis/components';

grid.addEventListener('grid:edit', (e) => {
  const { cell, key } = e.detail;
  const typed = key?.length === 1;
  openCellEditor({
    cell,
    host: scroller,                       // position: relative; contains the cell
    value: rawValueFor(cell),
    label: columnLabel(cell),
    mode: typed ? 'enter' : 'edit',
    initialText: typed ? key : undefined,
    enterMoves: 'down',
    validate: v => v.trim() !== '' || 'Required',
    commit: v => saveCell(cell, v),
    onClose: ({ move }) => focusNeighbour(cell, move),
  });
  if (typed) e.preventDefault();          // the editor already has the character
});
```

The editor follows the same keys as the table. Started by typing (`mode: 'enter'`), the arrow keys commit and move. Started otherwise (`'edit'`), they move the caret, and F2 switches between the two. Leaving the editor commits, unless the value is invalid. Call `reposition()` after the grid scrolls or resizes.

## API reference

### DataTable

The `<a-data-table>` element class. Exported from `arethesis/components` and `arethesis/components/data-table`. It extends [Component](../components.md), so `on()`, `ready`, `refetch()` and the rest are available too.

```ts
class DataTable extends Component {
  configure<Row extends object = DataRecord>(config: DataTableConfig<Row>): void;
  readonly view: ListView | null;
  readonly selected: string | null;
  readonly editing: CellEditor | null;
  setFilters(filters: ListFilters): Promise<void>;
  setSort(sort: SortConfig[]): Promise<void>;
}
```

| Member | Description |
| --- | --- |
| `configure(config)` | Set the columns and data source. `Row`, the shape of the list's objects, types the `save` function. Creates (or reuses) the ListView and renders once the element is ready. Calling it again replaces the setup |
| `view` | The ListView the table shows, or `null` before `configure()` |
| `selected` | The selected row's id, or `null` |
| `editing` | The open cell editor, or `null` |
| `setFilters(filters)` | Replace the list's filters (query parameters by name, as in a `ListViewConfig`) and reload from the first page |
| `setSort(sort)` | Replace the list's sort, update the headers, and reload from the first page |

Events (bubbling `CustomEvent`s on the element):

| Event | Detail | When |
| --- | --- | --- |
| `row-select` | `DataTableRowSelectDetail`: `{ id: string }` | A row was selected by click or Space |
| `save` | `DataTableSaveDetail<Row>`: `{ id: string, changes: Partial<Row> }` | An edit was saved (or applied, without `save`) |
| `save-error` | `DataTableSaveErrorDetail<Row>`: `{ id: string, changes: Partial<Row>, error: Error }` | Saving failed and the change was rolled back. `error` is often an `HttpError` |

The detail types are exported from `arethesis/components`. `Row` defaults to `DataRecord` (from `arethesis/core`). Name it for typed listeners:

```ts
import type { DataTableSaveErrorDetail } from 'arethesis/components';

table.on<DataTableSaveErrorDetail<Person>>('save-error', ({ changes, error }) => console.warn(changes.salary, error.message));
```

### DataTableConfig

What `configure()` takes. Type exported from `arethesis/components`. `Row` is the shape of the list's objects; it defaults to `DataRecord`.

```ts
interface DataTableConfig<Row extends object = DataRecord> {
  columns: DataTableColumn[];
  list: ListView | ListViewConfig;
  save?: { endpoint: string; method?: 'PATCH' | 'PUT' | 'POST' }
    | ((id: string, changes: Partial<Row>) => Promise<Partial<Row> | void>);
  caption?: string;
  enterMoves?: 'down' | 'none';
  emptyText?: string;
  threshold?: number;
  virtualize?: boolean | { rowHeight?: number; overscan?: number };
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `columns` | `DataTableColumn[]` | required | The columns, in order |
| `list` | `ListView \| ListViewConfig` | required | The rows: a ListView, or a config to create one |
| `save` | `{ endpoint, method? } \| (id, changes) => Promise<Partial<Row> \| void>` | none | Persists edits. An endpoint gets `{ [field]: value }` with `:id` filled in. A function may resolve to the saved object (merged into the store) or nothing. Edits are optimistic and roll back on failure |
| `save.endpoint` | `string` | required | Name of a registered endpoint |
| `save.method` | `'PATCH' \| 'PUT' \| 'POST'` | the endpoint's method, else `'PATCH'` | HTTP method |
| `caption` | `string` | `''` | Table caption (visually hidden) and accessible name. The name falls back to "Data table" |
| `enterMoves` | `'down' \| 'none'` | `'none'` | Where Enter goes after saving an edit |
| `emptyText` | `string` | `'No results'` | Text shown when the list is empty |
| `threshold` | `number` | `400` | How close to the bottom (px) the next page starts loading |
| `virtualize` | `boolean \| { rowHeight?, overscan? }` | `false` | Render only the rows on screen. Rows must be one height |
| `virtualize.rowHeight` | `number` | measured from the first row | Row height in px |
| `virtualize.overscan` | `number` | `8` | Rows rendered beyond each edge of the screen |

### DataTableColumn

One column. Type exported from `arethesis/components`.

```ts
interface DataTableColumn {
  field: string;
  label: string;
  displayType?: DisplayType;
  bind?: Omit<FieldBindConfig, 'selector' | 'field'>;
  sortable?: boolean;
  editable?: boolean | {
    type?: 'text' | 'number' | 'date' | 'email' | 'url' | 'select';
    choices?: string[];
    validation?: FieldValidationConfig;
  };
  width?: string;
  align?: 'start' | 'center' | 'end';
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `field` | `string` | required | The object field shown. Also set as `data-col` on the cells |
| `label` | `string` | required | Header text and the editor's accessible name |
| `displayType` | `DisplayType` | `'text'` | How the value is shown (`'currency'`, `'date'`, `'badge'`, …). See [binding](../binding.md) |
| `bind` | `FieldBindConfig` (without `selector`, `field`) | none | Extra binding options, such as `format`, `currency`, `locale` or `emptyText` |
| `sortable` | `boolean` | `false` | Add a sort button to the header |
| `editable` | `boolean \| object` | `false` | Allow inline editing |
| `editable.type` | `'text' \| 'number' \| 'date' \| 'email' \| 'url' \| 'select'` | `'number'` for number and currency columns, `'date'` for date columns, else `'text'` | The editor's input type |
| `editable.choices` | `string[]` | none | Options for a `'select'` editor |
| `editable.validation` | `FieldValidationConfig` | none | Rules checked before saving |
| `width` | `string` | none | Initial width, e.g. `'12rem'`. Users can resize columns from the header's right edge |
| `align` | `'start' \| 'center' \| 'end'` | none | Text alignment, set as `data-align` on the header and cells |

### openCellEditor

Opens a floating cell editor. Exported from `arethesis/components`.

```ts
function openCellEditor(options: CellEditorOptions): CellEditor;
```

It's appended to `options.host`, placed over the cell, focused, and announced ("Editing Name"). `commit` is called only when the value changed and passed `validate`. `onClose` runs once, however the editor closes.

### CellEditorOptions

Type exported from `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `cell` | `HTMLElement` | required | The cell being edited. The editor is sized and placed over it |
| `host` | `HTMLElement` | required | A positioned element containing the cell, usually its scroll container. The editor is placed in it |
| `value` | `string` | required | The raw value to edit (not the formatted text) |
| `type` | `CellEditorType` | `'text'` | The input type, or `'select'` for a list of choices |
| `choices` | `Array<string \| ListboxOption>` | `[]` | Options for `'select'`. A `ListboxOption` is `{ value, label?, disabled? }` |
| `label` | `string` | required | What is edited, for the accessible name and announcements |
| `mode` | `'enter' \| 'edit'` | `'edit'` | `'enter'` (started by typing): arrows commit and move. `'edit'`: arrows move the caret |
| `caret` | `number \| 'end' \| 'all'` | `'end'` | Where the caret starts: an offset, the end, or select all. Ignored by inputs without a selection API, such as number and date |
| `initialText` | `string` | none | Text to start with instead of `value` (type-to-edit) |
| `enterMoves` | `'down' \| 'none'` | `'none'` | Where Enter goes after committing. With `'down'`, Shift+Enter goes up |
| `validate` | `(value: string) => true \| string \| Promise<true \| string>` | none | Return `true`, or an error message to keep the editor open |
| `commit` | `(value: string) => void \| Promise<void>` | required | Save the new value |
| `onClose` | `(result: { committed: boolean, move: CellMove, reason: 'commit' \| 'cancel' \| 'blur' }) => void` | none | The editor closed. `move` says where focus should go |
| `announce` | `(message: string) => void` | a shared polite live region | Screen-reader announcements |

### CellEditor

The handle `openCellEditor()` returns. Type exported from `arethesis/components`.

```ts
interface CellEditor {
  readonly input: HTMLElement;
  readonly mode: 'enter' | 'edit';
  readonly closed: boolean;
  commit(move?: CellMove): Promise<boolean>;
  cancel(): void;
  reposition(): void;
}
```

| Member | Description |
| --- | --- |
| `input` | The `<input>`, or for `'select'` the listbox element |
| `mode` | The current mode. F2 switches it |
| `closed` | Whether the editor has closed |
| `commit(move?)` | Validate and commit, then close and report `move` (default `'none'`). Resolves to whether the editor closed. An unchanged value closes without calling `commit` |
| `cancel()` | Close without saving, as Escape does |
| `reposition()` | Re-align with the cell, after scrolling or resizing |

### CellMove

```ts
type CellMove = 'up' | 'down' | 'left' | 'right' | 'none';
```

Where focus should go after the editor closes.

### CellEditorType

```ts
type CellEditorType = 'text' | 'number' | 'date' | 'email' | 'url' | 'select';
```
