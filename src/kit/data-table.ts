/**
 * `<a-data-table>`: a ListView-backed table with sorting, infinite scroll,
 * inline editing with validation and optimistic saves, resizable columns and
 * spreadsheet-style keyboard navigation.
 *
 * Editing (see `kit/cell-editor`): click an editable cell, or select it with
 * the keyboard and press Enter or F2, or just start typing to replace its
 * value. Enter saves, Tab saves and moves right, Escape reverts; after
 * typing, the arrow keys save and move. Choice columns open a list whose
 * arrow keys never save by accident.
 *
 * ```ts
 * const table = document.querySelector('a-data-table');
 * table.configure({
 *   list: { type: 'Person', endpoint: 'listPeople', pageSize: 50 },
 *   columns: [
 *     { field: 'name', label: 'Name', sortable: true, editable: { validation: { rules: [{ type: 'required' }] } } },
 *     { field: 'role', label: 'Role', displayType: 'badge' },
 *     { field: 'salary', label: 'Salary', displayType: 'currency', align: 'end' },
 *   ],
 *   save: { endpoint: 'updatePerson' },
 * });
 * table.on('row-select', ({ id }) => card.bind({ type: 'Person', id }));
 * ```
 *
 * @module kit/data-table
 */

import { Component } from '../components/component';
import { defineComponent } from '../components/decorators';
import { getRuntime } from '../components/runtime';
import type { BindConfig, DisplayType, FieldBindConfig, FieldValidationConfig } from '../binding/types';
import type { ListFilters, ListView, ListViewConfig, SortConfig, StoredObject } from '../data/types';
import type { DataRecord } from '../utils/values';
import type { MixinInstance } from '../mixins/types';
import { mixinRegistry } from '../mixins/registry';
import { gridNavigationMixin } from '../mixins/grid-navigation';
import { resizableMixin } from '../mixins/resizable';
import { cssEscape } from '../utils/dom';
import { announce } from '../mixins/utils';
import { openCellEditor, type CellEditor, type CellMove } from './cell-editor';
import { caretAt, textOffset } from '../utils/text-ranges';

/** One column of an `<a-data-table>`. */
export interface DataTableColumn {
  /** The object field shown in this column. Also the column's key (`data-col`). */
  field: string;
  /** Header text, and the editor's accessible name. */
  label: string;
  /** How the value is displayed (`'currency'`, `'date'`, `'badge'`, …). `number`, `currency` and `date` also pick the editor's input type. @default 'text' */
  displayType?: DisplayType;
  /** Extra binding options (format, currency, locale, …). */
  bind?: Omit<FieldBindConfig, 'selector' | 'field'>;
  /** Show a sort button in the header. Clicking it sorts ascending, then toggles the direction. @default false */
  sortable?: boolean;
  /** Allow inline editing (a click, Enter, F2, or typing). */
  editable?: boolean | {
    /** The editor's input type. @default inferred from `displayType` (`number`, `date`), else `'text'` */
    type?: 'text' | 'number' | 'date' | 'email' | 'url' | 'select';
    /** The options of a `'select'` editor. */
    choices?: string[];
    /** Rules checked before saving; an invalid value keeps the editor open with the message. */
    validation?: FieldValidationConfig;
  };
  /** Initial width, e.g. `'12rem'`. */
  width?: string;
  /** Text alignment of the header and cells (set as `data-align`). */
  align?: 'start' | 'center' | 'end';
}

/**
 * What `DataTable.configure()` takes. `Row` is the shape of the objects in
 * the list, which types the `save` function.
 */
export interface DataTableConfig<Row extends object = DataRecord> {
  /** The columns, in order. */
  columns: DataTableColumn[];
  /** A ListView, or a config to create one. */
  list: ListView | ListViewConfig;
  /**
   * Persist inline edits. With `endpoint`, sends `PATCH` (or `method`) to that
   * registered endpoint with `{ [field]: value }` and `:id` filled in. Edits are
   * applied optimistically and rolled back on failure.
   */
  save?: {
    /** Name of a registered endpoint. Its URL's `:id` is filled with the row id. */
    endpoint: string;
    /** HTTP method. @default the endpoint's method, else 'PATCH' */
    method?: 'PATCH' | 'PUT' | 'POST';
  } | ((id: string, changes: Partial<Row>) => Promise<Partial<Row> | void>);
  /** Accessible table caption. */
  caption?: string;
  /** Where Enter goes after saving an edit: stay on the cell, or move down. @default 'none' */
  enterMoves?: 'down' | 'none';
  /** Text when the list is empty. @default 'No results' */
  emptyText?: string;
  /** Infinite scroll threshold in px. @default 400 */
  threshold?: number;
  /**
   * Render only the rows on screen, for long lists. Rows must be one height;
   * set `rowHeight` if they aren't measured right. @default false
   */
  virtualize?: boolean | {
    /** Row height in px. @default measured from the first row */
    rowHeight?: number;
    /** Rows rendered beyond each edge of the screen. @default 8 */
    overscan?: number;
  };
}

/** Detail of the `row-select` event. */
export interface DataTableRowSelectDetail {
  /** The selected row's id. */
  id: string;
}

/** Detail of the `save` event. */
export interface DataTableSaveDetail<Row extends object = DataRecord> {
  /** The edited row's id. */
  id: string;
  /** The saved fields. */
  changes: Partial<Row>;
}

/** Detail of the `save-error` event. */
export interface DataTableSaveErrorDetail<Row extends object = DataRecord> extends DataTableSaveDetail<Row> {
  /** Why saving failed (often an `HttpError`). The change has been rolled back. */
  error: Error;
}

const HTML = `
<template id="main">
  <div class="ar-table">
    <div class="ar-table__scroll" tabindex="-1">
      <table role="grid" aria-rowcount="-1">
        <caption class="ar-visually-hidden"></caption>
        <thead><tr></tr></thead>
        <tbody data-items></tbody>
      </table>
    </div>
    <div class="ar-table__status" role="status" aria-live="polite"></div>
  </div>
</template>
<template id="empty"><tr class="ar-table__empty"><td colspan="999"></td></tr></template>
<template id="loading"><tr class="ar-table__loading" aria-hidden="true"><td colspan="999"><div class="ar-skeleton"></div><div class="ar-skeleton"></div><div class="ar-skeleton"></div></td></tr></template>
<template id="error"><tr class="ar-table__error"><td colspan="999"><span data-error-message></span> <button type="button" class="ar-button" data-retry>Retry</button></td></tr></template>
`;

/**
 * `<a-data-table>`: an ARIA grid over a ListView, with sorting, infinite
 * scroll, resizable columns and inline editing. Call `configure()` to set it up.
 *
 * Events: `row-select` (`{ id }`), `save` (`{ id, changes }`) and
 * `save-error` (`{ id, changes, error }`).
 */
export class DataTable extends Component {
  #config: DataTableConfig<object> | null = null;
  #view: ListView | null = null;
  #instances: MixinInstance[] = [];
  #selected: string | null = null;
  #editor: CellEditor | null = null;

  /** Configure columns and the data source. `Row` types the `save` function. */
  configure<Row extends object = DataRecord>(config: DataTableConfig<Row>): void {
    this.#config = config;
    const { listViews } = getRuntime();
    this.#view = 'ids' in config.list ? config.list : listViews.getOrCreate(config.list);
    void this.ready.then(() => this.#setup());
  }

  /** The ListView the table shows, once configured. */
  get view(): ListView | null {
    return this.#view;
  }

  /** Currently selected row id. */
  get selected(): string | null {
    return this.#selected;
  }

  /** Change filters (reloads from the first page). */
  setFilters(filters: ListFilters): Promise<void> {
    if (!this.#view) return Promise.resolve();
    return getRuntime().listViews.update(this.#view.id, { filters });
  }

  /** Change the sort (reloads from the first page). */
  setSort(sort: SortConfig[]): Promise<void> {
    if (!this.#view) return Promise.resolve();
    const done = getRuntime().listViews.update(this.#view.id, { sort });
    this.#renderHeader();
    return done;
  }

  #setup(): void {
    const config = this.#config!;
    for (const m of this.#instances.splice(0)) m.destroy();
    const table = this.querySelector('table')!;
    const caption = this.querySelector('caption')!;
    caption.textContent = config.caption ?? '';
    table.setAttribute('aria-label', config.caption ?? 'Data table');
    this.#renderHeader();

    const fields: Record<string, FieldBindConfig> = {};
    for (const col of config.columns) {
      fields[col.field] = { ...col.bind, displayType: col.displayType ?? col.bind?.displayType, selector: `[data-col="${cssEscape(col.field)}"]` };
    }
    const bindConfig: BindConfig = {
      fields,
      itemTemplate: 'item',
      emptyTemplate: 'empty',
      loadingTemplate: 'loading',
      errorTemplate: 'error',
      infiniteScroll: { threshold: config.threshold ?? 400, root: 'self' },
      virtualize: config.virtualize
        ? {
          mode: 'window',
          scroller: '.ar-table__scroll',
          itemSize: typeof config.virtualize === 'object' ? config.virtualize.rowHeight : undefined,
          overscan: typeof config.virtualize === 'object' ? config.virtualize.overscan : undefined,
        }
        : undefined,
    };
    this.bind(this.#view!, bindConfig);

    const grid = mixinRegistry.ensure('grid-navigation', gridNavigationMixin).apply(table, 'grid-navigation', { cellSelector: 'td[data-col], th[data-col]', rowSelector: 'tr:not(.ar-virtual-spacer)' });
    if (grid) this.#instances.push(grid);
    this.listen(table, 'grid:edit', (e: Event) => {
      const { cell, key } = (e as CustomEvent<{ cell: HTMLElement; key?: string }>).detail;
      // Enter or Space on a sortable header sorts (grid-navigation would otherwise swallow the key).
      const sort = cell.matches('th') ? cell.querySelector<HTMLButtonElement>('.ar-table__sort') : null;
      if (sort && (key === 'Enter' || key === ' ')) {
        e.preventDefault();
        sort.click();
        return;
      }
      // Tell grid-navigation we put the typed character in the editor ourselves.
      if (this.#edit(cell, key)) e.preventDefault();
    });
    this.listen(table, 'click', (e: Event) => {
      const me = e as MouseEvent;
      const target = me.target as Element;
      const row = target.closest('tbody tr[data-id]');
      if (row) this.#select(row.getAttribute('data-id')!);
      // A click edits an editable cell, with the caret where you clicked.
      const cell = target.closest<HTMLElement>('tbody td[data-col]');
      if (cell && cell.getAttribute('aria-readonly') === 'false' && me.detail <= 1 && !target.closest('a, button, input, select, textarea')) {
        this.#edit(cell, 'click', caretFromPoint(cell, me.clientX, me.clientY));
      }
    });
    this.listen(table, 'keydown', (e: Event) => {
      const ke = e as KeyboardEvent;
      if (ke.key === ' ' && (ke.target as Element).closest('tbody td')) {
        const row = (ke.target as Element).closest('tr[data-id]');
        if (row) {
          ke.preventDefault();
          this.#select(row.getAttribute('data-id')!);
        }
      }
    });
  }

  #renderHeader(): void {
    const config = this.#config;
    const row = this.querySelector('thead tr');
    if (!config || !row) return;
    const sort = this.#view?.sort[0];
    // Re-rendering the header replaces its cells; keep focus on the same column.
    const focused = row.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const focusedCol = focused?.closest<HTMLElement>('th')?.dataset.col;
    const focusedButton = focused?.matches('button') ?? false;
    row.replaceChildren(...config.columns.map((col, index) => {
      const th = document.createElement('th');
      th.scope = 'col';
      th.dataset.col = col.field;
      th.setAttribute('aria-colindex', String(index + 1));
      if (col.width) th.style.width = col.width;
      if (col.align) th.dataset.align = col.align;
      if (col.sortable) {
        const active = sort?.field === col.field;
        th.setAttribute('aria-sort', active ? (sort!.direction === 'asc' ? 'ascending' : 'descending') : 'none');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ar-table__sort';
        button.textContent = col.label;
        const icon = document.createElement('span');
        icon.setAttribute('aria-hidden', 'true');
        icon.className = 'ar-table__sort-icon';
        icon.textContent = active ? (sort!.direction === 'asc' ? '▲' : '▼') : '↕';
        button.appendChild(icon);
        button.addEventListener('click', () => {
          const direction: SortConfig['direction'] = active && sort!.direction === 'asc' ? 'desc' : 'asc';
          void this.setSort([{ field: col.field, direction }]);
        });
        th.appendChild(button);
      } else {
        th.textContent = col.label;
      }
      const resize = mixinRegistry.ensure('resizable', resizableMixin).apply(th, 'resizable', { handles: ['e'], minWidth: 60 });
      if (resize) this.#instances.push(resize);
      return th;
    }));
    if (focusedCol !== undefined) {
      const th = row.querySelector<HTMLElement>(`th[data-col="${cssEscape(focusedCol)}"]`);
      const button = focusedButton ? th?.querySelector('button') : null;
      if (button) button.focus();
      else if (th) {
        th.tabIndex = 0;
        th.focus();
      }
    }
  }

  protected override async loadTemplate(templateId: string): Promise<DocumentFragment | null> {
    if (templateId === 'item' && this.#config) {
      const tr = document.createElement('tr');
      for (const [i, col] of this.#config.columns.entries()) {
        const td = document.createElement('td');
        td.dataset.col = col.field;
        td.setAttribute('aria-colindex', String(i + 1));
        if (col.align) td.dataset.align = col.align;
        if (col.editable) td.setAttribute('aria-readonly', 'false');
        tr.appendChild(td);
      }
      const fragment = document.createDocumentFragment();
      fragment.appendChild(tr);
      return fragment;
    }
    const fragment = await super.loadTemplate(templateId);
    if (fragment && templateId === 'empty') {
      const td = fragment.querySelector('td');
      if (td) td.textContent = this.#config?.emptyText ?? 'No results';
    }
    return fragment;
  }

  protected override onItemRender(element: Element, obj: StoredObject): void {
    element.setAttribute('aria-selected', String(obj.id === this.#selected));
  }

  protected override onItemPosition(element: Element, index: number): void {
    // Row 1 is the header.
    element.setAttribute('aria-rowindex', String(index + 2));
  }

  protected override onListChange(view: ListView): void {
    const status = this.querySelector('.ar-table__status');
    const table = this.querySelector('table');
    // Count the header row; -1 means "unknown" while more pages may follow.
    const rows = view.totalCount ?? (view.hasMore ? undefined : view.ids.length);
    if (table) table.setAttribute('aria-rowcount', String(rows === undefined ? -1 : rows + 1));
    if (table) mixinRegistry.get(table, 'grid-navigation')?.refresh();
    if (!status) return;
    const shown = view.ids.length;
    status.textContent = view.status === 'loading' ? 'Loading…'
      : view.status === 'loading-more' ? `Showing ${shown}${view.totalCount !== undefined ? ` of ${view.totalCount}` : ''}, loading more…`
        : view.status === 'error' ? 'Could not load data.'
          : `Showing ${shown}${view.totalCount !== undefined ? ` of ${view.totalCount}` : ''}`;
  }

  #select(id: string): void {
    this.#selected = id;
    this.querySelectorAll('tbody tr[data-id]').forEach(tr => tr.setAttribute('aria-selected', String(tr.getAttribute('data-id') === id)));
    this.emit<DataTableRowSelectDetail>('row-select', { id });
  }

  /** The cell being edited, if any. */
  get editing(): CellEditor | null {
    return this.#editor && !this.#editor.closed ? this.#editor : null;
  }

  /**
   * Start editing a cell. `key` is how: a typed character (replaces the value),
   * 'Enter', 'F2', 'click' or 'dblclick'. Returns true if a typed character
   * was put in the editor (so the key's default should be prevented).
   */
  #edit(cell: HTMLElement, key?: string, caret?: number): boolean {
    if (this.editing) return false;
    const config = this.#config;
    const field = cell.dataset.col;
    const id = cell.closest('tr')?.getAttribute('data-id');
    const col = config?.columns.find(c => c.field === field);
    if (!config || !field || !id) return false;
    if (!col?.editable) {
      if (key === 'Enter' || key === 'F2' || (key && key.length === 1)) announce(`${col?.label ?? 'This cell'} is read only`);
      return false;
    }
    const opts = typeof col.editable === 'object' ? col.editable : {};
    const { store } = getRuntime();
    const type = this.#view!.type;
    const raw = store.getData(type, id)?.[field];
    const isNumber = opts.type === 'number' || col.displayType === 'number' || col.displayType === 'currency';
    const inputType = opts.type ?? (isNumber ? 'number' : col.displayType === 'date' ? 'date' : 'text');
    const typed = !!key && key.length === 1;
    const host = this.querySelector<HTMLElement>('.ar-table__scroll')!;
    // Keep the row rendered while it's edited, even if it scrolls away.
    const unpin = this.pinItem(id);
    this.#editor = openCellEditor({
      cell,
      host,
      // Edit the raw value, not the formatted one (e.g. 1234 rather than "$1,234.00").
      value: raw === null || raw === undefined ? '' : String(raw),
      type: inputType,
      choices: opts.choices,
      label: col.label,
      mode: typed ? 'enter' : 'edit',
      initialText: typed && inputType !== 'select' ? key : undefined,
      caret: caret ?? 'end',
      enterMoves: config.enterMoves ?? 'none',
      validate: opts.validation
        ? async (value: string) => {
          const error = await getRuntime().binder.validationEngine.validateField(field, value, opts.validation!, { ...store.getData(type, id) });
          return error ? error.message : true;
        }
        : undefined,
      commit: value => this.#save(type, id, { [field]: isNumber ? Number(value) : value }),
      onClose: ({ move, reason }) => {
        this.#editor = null;
        unpin();
        // Clicking elsewhere moved focus already; otherwise go back to (or on from) the cell.
        if (reason !== 'blur') this.#moveFrom(cell, move);
      },
    });
    // Type-to-edit on a choice cell jumps to the first matching option.
    if (typed && inputType === 'select') this.#editor.input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    return typed;
  }

  /** Focus the cell next to `cell` in a direction (or `cell` itself). */
  #moveFrom(cell: HTMLElement, move: CellMove): void {
    let target: HTMLElement | null = cell.isConnected ? cell : null;
    const row = cell.closest('tr');
    if (row && move !== 'none') {
      const cells = Array.from(row.querySelectorAll<HTMLElement>('td[data-col]'));
      const col = cells.indexOf(cell);
      if (move === 'left' || move === 'right') {
        target = cells[col + (move === 'right' ? 1 : -1)] ?? cell;
      } else {
        const rows = Array.from(this.querySelectorAll<HTMLElement>('tbody tr[data-id]'));
        const next = rows[rows.indexOf(row as HTMLElement) + (move === 'down' ? 1 : -1)];
        target = next?.querySelectorAll<HTMLElement>('td[data-col]')[col] ?? cell;
      }
    }
    target?.focus();
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  async #save(type: string, id: string, changes: DataRecord): Promise<void> {
    const save = this.#config?.save;
    const app = getRuntime();
    const apiCall = async (): Promise<object | void> => {
      if (!save) return;
      if (typeof save === 'function') return save(id, changes);
      const endpoint = app.http.getEndpoint(save.endpoint);
      if (!endpoint) throw new Error(`Unknown endpoint "${save.endpoint}"`);
      return app.http.request<DataRecord | void>({ url: endpoint.url, method: save.method ?? endpoint.method ?? 'PATCH', params: { id }, body: changes });
    };
    try {
      await app.optimistic.update<object>(type, id, changes, apiCall);
      this.emit<DataTableSaveDetail>('save', { id, changes });
    } catch (error) {
      this.emit<DataTableSaveErrorDetail>('save-error', { id, changes, error: error instanceof Error ? error : new Error(String(error)) });
      const row = this.itemElement(id);
      row?.classList.add('is-error');
      setTimeout(() => row?.classList.remove('is-error'), 1500);
    }
  }

  protected override onDisconnected(): void {
    for (const m of this.#instances.splice(0)) m.destroy();
  }
}

/** The text offset under a point in a cell, for putting the caret where the user clicked. */
function caretFromPoint(cell: HTMLElement, x: number, y: number): number | undefined {
  const caret = caretAt(x, y, cell.ownerDocument);
  return caret && cell.contains(caret.node) ? textOffset(cell, caret.node, caret.offset) : undefined;
}

/** Define `<a-data-table>` (idempotent). `import 'arethesis/components/data-table'` calls this. */
export function defineDataTable(): void {
  defineComponent({ tag: 'a-data-table', html: HTML })(DataTable);
}
