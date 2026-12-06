# Sheet

`<a-sheet>` is a spreadsheet: a grid of cells with formulas, range selection, clipboard, fill and undo. Its engine, `SheetModel`, and the formula functions are exported too, for computing sheets without the element.

```ts
import 'arethesis/components/sheet';
```

## Getting started

```html
<a-sheet id="ledger"></a-sheet>
```

```ts
const sheet = document.querySelector('#ledger');

sheet.configure({
  rows: 200,
  cols: 12,
  label: 'Ledger',
  cells: {
    A1: 'Polis', B1: 'Tribute',
    A2: 'Athens', B2: '6',
    A3: 'Samos', B3: '9',
    A9: 'Total', B9: '=SUM(B2:B8)',
  },
});

sheet.getValue('B9'); // 15
```

Cell contents are always strings, the way you'd type them. Text that reads as a number (`'6'`, `'1,234'`) is a number, `TRUE` and `FALSE` are booleans, and anything starting with `=` is a formula.

## Saving and sharing edits

The sheet doesn't save anything itself. Listen for `sheet:change`, which carries the raw content of every cell your user changed, by address:

```ts
sheet.on('sheet:change', ({ changes }) => {
  // { B2: '7', B3: '' } — '' means the cell was cleared
  api.patch('/ledger', changes);
});
```

It fires for typing, the formula bar, paste, fill, clear, undo and redo, and for local `setCells()` calls.

To apply someone else's edits, such as from a [WebSocket channel](../realtime.md), pass `remote: true`. The cells are briefly highlighted (with `data-by` set to the name you pass), the change doesn't fire `sheet:change`, and it isn't added to the undo history:

```ts
channel.on('cells', ({ changes, user }) => sheet.setCells(changes, { remote: true, by: user.name }));
```

A remote edit also removes those cells from your own undo history, so undo never overwrites someone else's change.

## Formulas

A formula starts with `=`. Some examples:

- `=B2*1.1`
- `=SUM(B2:B8) / COUNT(B2:B8)`
- `=IF(B9 > 100, "Over budget", "OK")`
- `=A2 & " (" & B2 & ")"`
- `=ROUND(AVERAGE($B$2:$B$8), 1)`

- **Values:** numbers (`12`, `3.5`, `.5`, `1e3`), text in double quotes (`"a ""quoted"" word"`), and `TRUE` and `FALSE`.
- **References:** `A1`, with `$` to anchor the column or row when copying (`$A$1`, `A$1`, `$A1`). Ranges like `A1:B9` are used inside functions. Column letters and function names are case-insensitive.
- **Operators**, from lowest to highest precedence: comparisons `=`, `<>`, `<`, `>`, `<=`, `>=`; then `&` (join as text); `+` and `-`; `*` and `/`; `^`; and unary `-` and `+`. Every operator is left-associative. As in Excel, `-2^2` is `4` (the minus belongs to the 2), while `0-2^2` is `-4`, and `2^3^2` is `(2^3)^2`, `64`. Use parentheses to group.
- **Comparisons** compare numbers as numbers, and anything else as text, ignoring case.
- **Empty cells** count as `0` in arithmetic and `""` in text.

### Functions

| Function | Result |
| --- | --- |
| `SUM(values…)` | The total. Text and blank cells inside ranges are skipped |
| `AVERAGE(values…)` | The mean of the numbers. `#DIV/0!` if there are none. `AVG` is an alias |
| `MIN(values…)` | The smallest number, or `0` if there are none |
| `MAX(values…)` | The largest number, or `0` if there are none |
| `COUNT(values…)` | How many values are numbers |
| `IF(condition, then, else)` | `then` if the condition is true (non-zero, non-empty text, or `TRUE`), else `else`. Missing branches give `TRUE` and `FALSE` |
| `ROUND(value, digits)` | Rounded to `digits` decimal places (default 0; negative rounds to tens, hundreds, …) |
| `ABS(value)` | The absolute value |
| `CONCAT(values…)` | Every value joined as text, ranges included |

Each argument can be a value, a reference, a range, or another formula. In `SUM`, `AVERAGE`, `MIN` and `MAX`, text and blanks inside a range are skipped, but a value given directly (a literal or a single reference) is converted to a number: text that isn't a number gives `#VALUE!`, and `TRUE` counts as 1.

### Errors

Errors are values: they show in the cell, and any formula that reads the cell gets the same error. Hovering a cell shows what its error means.

| Error | Meaning |
| --- | --- |
| `#REF!` | Refers to a cell outside the sheet |
| `#DIV/0!` | Divides by zero |
| `#VALUE!` | Uses text where a number is needed, or a range outside a function |
| `#NAME?` | Unknown function |
| `#CYCLE!` | Refers to itself, directly or through other cells |
| `#ERROR!` | The formula can't be parsed |

### Recalculation

The model keeps a dependency graph between cells. Changing a cell recalculates only the cells that depend on it, in order. Cells in a cycle, and every cell that reads one, get `#CYCLE!` instead of looping.

## Selecting, editing and the clipboard

The sheet has a name box (the selected address or range) and a formula bar above the grid. The formula bar edits the active cell: Enter saves and moves down, Escape reverts. For a read-only cell it's read-only too.

Editing a cell works like [`<a-data-table>`](data-table.md): a click edits, typing replaces the value, Enter saves and moves down, Escape reverts.

| Key | Action |
| --- | --- |
| Arrow keys | Move. With Shift, extend the selection |
| Ctrl/Cmd+arrow | Jump to the edge of the sheet |
| Home / End | First / last column of the row. With Ctrl/Cmd, the first / last cell of the sheet |
| Page Up / Page Down | Move by a screen of rows |
| Tab / Shift+Tab | Move right / left. At the last (or first) cell of a row, focus leaves the grid |
| Enter or F2 | Edit the active cell |
| Shift+Enter | Move up |
| A character | Edit, replacing the value. The arrow keys then save and move |
| Delete or Backspace | Clear the selected cells |
| Escape | Collapse the selection to the active cell |
| Ctrl/Cmd+A | Select the whole sheet |
| Ctrl/Cmd+C, X, V | Copy, cut, paste |
| Ctrl/Cmd+D | Fill down: copy the selection's first row into the rest |
| Ctrl/Cmd+R | Fill right: copy the selection's first column into the rest |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z | Redo |

With a mouse, press and drag to select a range (Shift+click extends it), and click without dragging to edit.

- **Clipboard:** copying puts the displayed values on the clipboard as tab-separated text, which other spreadsheet apps paste. Pasting tab-separated text fills cells from the active cell. Copying and pasting between `<a-sheet>`s keeps formulas and shifts their relative references.
- **Fill:** shifts relative references, so filling `=B2*2` down gives `=B3*2`, `=B4*2`, and so on.
- **Undo** covers your own edits, up to 200 steps.
- **Read-only cells** (see `readOnly`) can't be edited in the grid or the formula bar, cleared, filled or pasted into.

## Accessibility

- The grid is one focusable `role="grid"` with `aria-activedescendant`, so screen readers follow the active cell. It has row and column headers, `aria-rowcount`, `aria-colcount` and `aria-selected` on the selected range.
- Only the visible rows (and the active one) are rendered. Rows are 32px tall.
- Editing, saving, clearing, filling, copying, pasting, drag selections, undo and redo are announced.
- Tab and Shift+Tab move along a row and leave the grid at its last or first cell, so keyboard focus is never trapped.
- The name box is a polite live region, and the formula bar is labelled "Cell contents (formula bar)".

## Styling

| Hook | Use |
| --- | --- |
| `--ar-sheet-height` | Height of the grid's scroll area. Default `28rem` |
| `.ar-sheet__bar`, `.ar-sheet__name`, `.ar-sheet__formula` | The bar, name box and formula bar |
| `.ar-sheet__table`, `.ar-sheet__rowhead`, `.ar-sheet__corner` | The grid and its headers |
| `td[data-kind]` | `number`, `text`, `bool` or `error`, from the computed value |
| `td.is-active`, `td[aria-selected="true"]` | The active cell and the selected range |
| `td.is-formula` | A cell holding a formula |
| `td.is-remote[data-by]` | A cell just changed with `remote: true` |
| `td[aria-readonly="true"]` | A read-only cell |

## Using the engine on its own

`SheetModel` is the engine without the grid. Use it to compute a sheet on the server, or in a worker:

```ts
import { SheetModel } from 'arethesis/components';

const model = new SheetModel(100, 10);
const changed = model.set({ A1: '120', A2: '80', A3: '=A1-A2' });
model.getValue('A3');      // 40
model.getRaw('A3');        // '=A1-A2'
changed;                   // Set { 'A1', 'A2', 'A3' }
```

The lower-level functions parse and evaluate one formula, and shift references:

```ts
import { parseFormula, evaluateFormula, shiftFormula } from 'arethesis/components';

const tree = parseFormula('SUM(A1:A3) * 2');    // without the leading '='
evaluateFormula(tree, { get: ref => values[ref] ?? '', rows: 100, cols: 10 });

shiftFormula('=A1+$B$1', 2, 1);                  // '=B3+$B$1'
```

Importing from `arethesis/components` registers every kit element. `arethesis/components/sheet` exports only `Sheet`.

## API reference

### Sheet

The `<a-sheet>` element class. Exported from `arethesis/components` and `arethesis/components/sheet`. It extends [Component](../components.md).

```ts
class Sheet extends Component {
  configure(config: SheetConfig): void;
  readonly model: SheetModel;
  readonly active: string;
  readonly selection: string;
  getValue(addr: string): CellValue;
  setCells(changes: Record<string, string>, options?: { remote?: boolean; by?: string }): void;
  select(addr: string, extend?: boolean): void;
  undo(): boolean;
  redo(): boolean;
  redraw(): void;
}
```

| Member | Description |
| --- | --- |
| `configure(config)` | Set the size and contents, replacing everything and clearing the undo history. Options you leave out go back to their defaults |
| `model` | The `SheetModel` behind the sheet |
| `active` | The active cell's address, e.g. `"B2"` |
| `selection` | The selected range, e.g. `"B2:C5"`, or one address |
| `getValue(addr)` | A cell's computed value. Empty cells give `''` |
| `setCells(changes, options?)` | Set raw contents by address (`''` clears). Addresses outside the sheet are ignored. Local changes are undoable and fire `sheet:change`. `{ remote: true }` applies someone else's edit, highlighted for 1.5 seconds, and `by` labels it |
| `select(addr, extend?)` | Move the active cell. With `extend`, keep the anchor, selecting the range between |
| `undo()` | Undo the last local edit. Returns `false` if there was none |
| `redo()` | Redo the last undone edit. Returns `false` if there was none |
| `redraw()` | Render now instead of on the next frame |

Events:

| Event | Detail | When |
| --- | --- | --- |
| `sheet:change` | `SheetChangeDetail`: `{ changes: Record<string, string> }` | Local edits, including undo and redo. Raw contents by address; `''` means cleared |
| `sheet:select` | `SheetSelectDetail`: `{ active: string, range: string }` | The active cell or selection changed |

The detail types are exported from `arethesis/components`, for typed listeners: `sheet.on<SheetChangeDetail>('sheet:change', ({ changes }) => …)`.

### SheetConfig

Type exported from `arethesis/components`.

```ts
interface SheetConfig {
  rows?: number;
  cols?: number;
  cells?: Record<string, string>;
  label?: string;
  formatNumber?: (value: number, addr: string) => string;
  widths?: Record<string, number>;
  readOnly?: (addr: string) => boolean;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `rows` | `number` | `100` | Number of rows |
| `cols` | `number` | `10` | Number of columns |
| `cells` | `Record<string, string>` | none | Initial contents: raw text or `=formulas`, by address |
| `label` | `string` | `'Spreadsheet'` | The grid's accessible name |
| `formatNumber` | `(value: number, addr: string) => string` | locale format, up to 2 decimals | Format a computed number for display (and for copying) |
| `widths` | `Record<string, number>` | `120` for each | Column widths in px, by column letter: `{ A: 160 }` |
| `readOnly` | `(addr: string) => boolean` | none | Cells that can't be edited in the grid or formula bar, such as headings. `setCells()` can still change them |

```ts
sheet.configure({
  cells: { A1: 'Item', B1: 'Price' },
  readOnly: addr => /^[A-Z]+1$/.test(addr),  // row 1
  formatNumber: (v, addr) => addr.startsWith('B') ? `₯${v.toFixed(2)}` : String(v),
  widths: { A: 200 },
});
```

### SheetModel

The spreadsheet engine. Exported from `arethesis/components`.

```ts
class SheetModel {
  constructor(rows: number, cols: number);
  readonly rows: number;
  readonly cols: number;
  getRaw(addr: string): string;
  getValue(addr: string): CellValue;
  entries(): Array<[string, string]>;
  set(changes: Record<string, string>): Set<string>;
}
```

| Member | Description |
| --- | --- |
| `new SheetModel(rows, cols)` | An empty sheet. References past `rows` or `cols` are `#REF!` |
| `rows`, `cols` | The size |
| `getRaw(addr)` | What was typed into a cell, or `''` |
| `getValue(addr)` | The computed value, or `''` |
| `entries()` | Every non-empty cell as `[address, raw]` |
| `set(changes)` | Set raw contents (`''` clears) and recalculate. Returns the addresses whose value changed |

### parseFormula

```ts
function parseFormula(src: string): FormulaNode;
```

Parses a formula without its leading `=` into a syntax tree (a `FormulaNode`). Throws a `FormulaError` with `#ERROR!` on bad syntax. Exported from `arethesis/components` (it's `parse` in the source).

### evaluateFormula

```ts
function evaluateFormula(node: FormulaNode, ctx: EvalContext): CellValue;
```

Evaluates a tree from `parseFormula`. References beyond `ctx.rows` or `ctx.cols` give `#REF!`. Exported from `arethesis/components`.

### EvalContext

What `evaluateFormula` reads cells through. Type exported from `arethesis/components`.

```ts
interface EvalContext {
  get(ref: string): CellValue;
  rows: number;
  cols: number;
}
```

| Member | Description |
| --- | --- |
| `get(ref)` | A cell's computed value by address, without `$` (`'B7'`). Return `''` for an empty cell |
| `rows`, `cols` | The sheet's size |

### FormulaNode

A parsed formula, as `parseFormula` returns it. Type exported from `arethesis/components`.

```ts
type FormulaNode =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'bool'; v: boolean }
  | { k: 'ref'; ref: string }
  | { k: 'range'; from: string; to: string }
  | { k: 'unary'; op: string; arg: FormulaNode }
  | { k: 'bin'; op: string; l: FormulaNode; r: FormulaNode }
  | { k: 'call'; name: string; args: FormulaNode[] };
```

References are upper-case and keep their `$` anchors. Function names are upper-case.

### shiftFormula

```ts
function shiftFormula(raw: string, dRow: number, dCol: number): string;
```

Moves a formula's relative references by `dRow` rows and `dCol` columns, as fill and paste do. `$`-anchored parts stay. References pushed above row 1 or left of column A become `#REF!`. Text that doesn't start with `=`, and string literals in formulas, are returned unchanged. Exported from `arethesis/components`.

### FormulaError

```ts
class FormulaError {
  constructor(code: ErrorCode);
  readonly code: ErrorCode;
  toString(): string;
}
```

An error value. `toString()` returns the code. Check for one with `value instanceof FormulaError`. Exported from `arethesis/components`.

### address, parseAddress, colName, colIndex

```ts
function address(row: number, col: number): string;              // address(0, 1) → 'B1'
function parseAddress(addr: string): { row: number; col: number } | null;  // 'B7' → { row: 6, col: 1 }
function colName(index: number): string;                         // 0 → 'A', 26 → 'AA'
function colIndex(name: string): number;                         // 'A' → 0, 'AA' → 26
```

Convert between `A1`-style addresses and 0-based positions. `parseAddress` accepts `$` anchors and up to three column letters, and returns `null` for anything else. Exported from `arethesis/components`.

### CellValue

```ts
type CellValue = number | string | boolean | FormulaError;
```

A computed value. Empty cells are `''`.

### ErrorCode

```ts
type ErrorCode = '#REF!' | '#DIV/0!' | '#VALUE!' | '#NAME?' | '#CYCLE!' | '#ERROR!';
```
