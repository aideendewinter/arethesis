/**
 * Mixin types.
 *
 * @module mixins/types
 */

import type { ListboxOptions } from './listbox';
import type { IntentCancelReason, IntentInstance, IntentOptions, IntentTarget, IntentVia } from './intent';
import type { SelectionMenuInstance, SelectionMenuOptions } from './selection-menu';
import type { CaretCompleteInstance, CaretCompleteOptions, CaretItem } from './caret-complete';

/**
 * A mixin applied to one element. Each mixin extends it with its own methods
 * (`DraggableInstance`, `TooltipInstance`…).
 *
 * @typeParam O - The mixin's options.
 */
export interface MixinInstance<O = object> {
  /** The mixin's registered name, such as `'tooltip'`. */
  name: string;
  /** The element the mixin is applied to. */
  element: HTMLElement;
  /** The options the mixin was applied with. */
  options: O;
  /** Remove listeners and generated DOM. */
  destroy(): void;
}

/**
 * A function that adds a behavior to an element and returns its instance.
 *
 * The options parameter is checked bivariantly (as a method's would be), so a
 * mixin typed for its own options can be stored where a `MixinFunction` with
 * the default options is expected.
 *
 * @typeParam O - The mixin's options.
 * @typeParam I - The instance it returns.
 */
export type MixinFunction<O extends object = object, I extends MixinInstance = MixinInstance<O>> = {
  bivarianceHack(element: HTMLElement, options: O): I;
}['bivarianceHack'];

/** A mixin with the mixins it needs or can't be combined with. */
export interface MixinDefinition<O extends object = object, I extends MixinInstance = MixinInstance<O>> {
  /** Applies the mixin to an element. */
  fn: MixinFunction<O, I>;
  /** Mixins applied first if missing, with the options the element's attributes declare for them. */
  dependencies?: string[];
  /** Mixins that cannot be combined with this one on the same element. */
  conflicts?: string[];
}

/** An event detail with no fields. */
export type EmptyDetail = Record<string, never>;

/** A size in px. */
export interface Size {
  /** Width, in px. */
  width: number;
  /** Height, in px. */
  height: number;
}

/** A point in px. */
export interface Point {
  /** Horizontal coordinate, in px. */
  x: number;
  /** Vertical coordinate, in px. */
  y: number;
}

/** Options for the `draggable` mixin. */
export interface DraggableOptions {
  /** Selector for a drag handle inside the element. */
  handle?: string;
  /** Constrain movement to one axis. @default 'both' */
  axis?: 'x' | 'y' | 'both';
  /** Keep the element inside `'parent'`, `'window'`, a selector, or an element. */
  containment?: 'parent' | 'window' | string | HTMLElement;
  /** Snap to a grid `[x, y]` in px. */
  grid?: [number, number];
  /** Arrow-key step in px when focused. @default 10 */
  keyboardStep?: number;
  /** Called when a pointer drag starts. */
  onStart?: (detail: DragDetail) => void;
  /** Called on every pointer move during a drag. */
  onDrag?: (detail: DragDetail) => void;
  /** Called when a pointer drag ends, and after each arrow-key move. */
  onEnd?: (detail: DragDetail) => void;
}

/** Detail of the `draggable:*` events and callbacks. */
export interface DragDetail {
  /** Total offset from the original position. */
  x: number;
  /** Total vertical offset from the original position, in px. */
  y: number;
  /** Offset during this drag. */
  dx: number;
  /** Vertical offset during this drag, in px. */
  dy: number;
}

/** Options for the `editable` mixin. */
export interface EditableOptions {
  /** The editor: an `<input>` of this type, a `<textarea>` or a `<select>`. @default 'text' */
  type?: 'text' | 'textarea' | 'number' | 'date' | 'email' | 'url' | 'select';
  /** Options for `type: 'select'`. */
  choices?: Array<string | {
    /** The option's value. */
    value: string;
    /** The text shown for the option. */
    label: string;
  }>;
  /** Placeholder for input editors (not textarea or select). @default '' */
  placeholder?: string;
  /** Return `true`, or an error message. */
  validate?: (value: string) => true | string | Promise<true | string>;
  /** Save when focus leaves the input. @default true */
  saveOnBlur?: boolean;
  /** Called with the new value; throwing (or rejecting) restores the previous text. */
  onSave?: (value: string, element: HTMLElement) => void | Promise<void>;
  /** Called when editing is cancelled with Escape. */
  onCancel?: (element: HTMLElement) => void;
  /** Accessible label for the input. @default the element's aria-label, or 'Edit' */
  label?: string;
}

/** Options for the `grid-navigation` mixin. */
export interface GridNavigationOptions {
  /** Selector for cells. @default '[data-cell], td, th[scope="col"], [role="gridcell"]' */
  cellSelector?: string;
  /** Selector for rows (rows without cells are skipped). @default '[data-row], tr, [role="row"]' */
  rowSelector?: string;
  /** Arrow keys wrap around at the edges. @default false */
  wrap?: boolean;
  /** `'exit'` (default): Tab leaves the grid. `'cells'`: Tab moves between cells. */
  tabBehavior?: 'exit' | 'cells';
  /** Rows moved by PageUp/PageDown. @default 10 */
  pageSize?: number;
  /** Called when a cell receives focus through the mixin, with how it got there. */
  onNavigate?: (cell: HTMLElement, direction: GridDirection) => void;
  /** Called when editing is requested: Enter, F2, a typed character, or `'dblclick'`. */
  onEdit?: (cell: HTMLElement, key?: string) => void;
}

/** Options for the `infinite-scroll` mixin. */
export interface InfiniteScrollOptions {
  /** Load when the end is within this many px. @default 300 */
  threshold?: number;
  /** Scroll root: the element itself, the viewport, or a selector. @default auto */
  root?: 'self' | 'viewport' | string;
  /** Selector for an existing sentinel element. */
  sentinel?: string;
  /** Load the next page. It may return a promise, which is awaited; its value is ignored. */
  loadMore?: () => void;
  /** Whether more pages exist. @default always true (or the ListView's hasMore) */
  hasMore?: () => boolean;
  /** Id of a ListView to page through (instead of `loadMore`). */
  view?: string;
}

/** Options for the `sortable` mixin. */
export interface SortableOptions {
  /** Selector for sortable items (direct children by default). */
  items?: string;
  /** Selector for a drag handle inside each item. Pointer drags start only from it. */
  handle?: string;
  /** Containers sharing a group accept each other's items. */
  group?: string;
  /** Layout direction. @default auto-detected */
  direction?: 'vertical' | 'horizontal';
  /** Class on the dragged item. @default 'is-sorting' */
  draggingClass?: string;
  /** Class on the drop placeholder. @default 'sortable-placeholder' */
  placeholderClass?: string;
  /** Duration (ms) of the slide and drop animations; 0 turns them off. Reduced motion always turns them off. @default 180 */
  animation?: number;
  /** Pixels a mouse or pen must move before a drag starts, so clicks still work. @default 5 */
  activationDistance?: number;
  /** On touch screens, how long (ms) to press before a drag starts, so swiping still scrolls. @default 200 */
  touchDelay?: number;
  /** Scroll containers and the page when dragging near their edges. @default true */
  autoScroll?: boolean;
  /** Called after an item moved (not when the move was cancelled or reverted). */
  onEnd?: (detail: SortDetail) => void;
}

/** Detail of `sortable:end`. */
export interface SortDetail {
  /** The item that moved. */
  item: HTMLElement;
  /** `data-id` of the item, if present. */
  id: string | null;
  /** The container it came from. */
  from: HTMLElement;
  /** The container it was dropped in. */
  to: HTMLElement;
  /** Its index among the items of `from` before the move. */
  oldIndex: number;
  /** Its index among the items of `to` after the move. */
  newIndex: number;
}

/** Options for the `resizable` mixin. */
export interface ResizableOptions {
  /** Edges/corners with handles. @default ['e', 's', 'se'] */
  handles?: Array<'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw'>;
  /** Smallest width, in px. @default 40 */
  minWidth?: number;
  /** Smallest height, in px. @default 24 */
  minHeight?: number;
  /** Largest width, in px. @default Infinity */
  maxWidth?: number;
  /** Largest height, in px. @default Infinity */
  maxHeight?: number;
  /** Arrow-key step in px. @default 10 */
  keyboardStep?: number;
  /** Called with the new size on every change. */
  onResize?: (size: Size) => void;
  /** Called with the final size when a drag ends, and after each arrow-key step. */
  onEnd?: (size: Size) => void;
}

/** Options for the `dropdown` mixin. */
export interface DropdownOptions {
  /** Filter options as the user types. @default true */
  searchable?: boolean;
  /** Placeholder for the combobox input. @default the select's placeholder attribute */
  placeholder?: string;
  /** Text when nothing matches. @default 'No matches' */
  emptyText?: string;
  /** Called with the new value when the user picks a different option. */
  onChange?: (value: string) => void;
}

/** Options for the `tooltip` mixin. */
export interface TooltipOptions {
  /** Text (defaults to `data-tooltip`, then `title`). */
  content?: string;
  /** Preferred side; it flips when there's no room. @default 'top' */
  placement?: 'top' | 'bottom' | 'left' | 'right';
  /** Show delay in ms. @default 300 */
  delay?: number;
}

/** One entry of a context menu. */
export interface ContextMenuItem {
  /** The text shown. */
  label?: string;
  /** Action name reported in `context-menu:select`. */
  action?: string;
  /** A keyboard shortcut shown beside the label (display only). */
  shortcut?: string;
  /** Shown but not selectable, and skipped by the keyboard. */
  disabled?: boolean;
  /** Styled as destructive (adds the `is-danger` class). */
  danger?: boolean;
  /** Render a separator instead of an item. */
  separator?: boolean;
}

/** Options for the `context-menu` mixin. */
export interface ContextMenuOptions {
  /** The menu entries. @default [] */
  items?: ContextMenuItem[];
  /** Selector for elements inside the host that open the menu. @default the host */
  target?: string;
  /** Called with the chosen action and the element the menu was opened on. */
  onSelect?: (action: string, target: HTMLElement) => void;
}

// ── Instances ──────────────────────────────────────────────────────────────

/** The instance returned by the `draggable` mixin. */
export interface DraggableInstance extends MixinInstance<DraggableOptions> {
  /** The current total offset, in px. */
  position(): Point;
  /** Move back to the original position. No event fires. */
  reset(): void;
}

/** The instance returned by the `editable` mixin. */
export interface EditableInstance extends MixinInstance<EditableOptions> {
  /** Start editing. */
  start(): void;
  /** Save the current value, as Enter does. */
  save(): Promise<void>;
  /** Cancel editing, as Escape does. */
  cancel(): void;
  /** Whether the editor is open. */
  isEditing(): boolean;
}

/** The instance returned by the `grid-navigation` mixin. */
export interface GridNavigationInstance extends MixinInstance<GridNavigationOptions> {
  /** Re-scan cells (call after rows are added or removed). */
  refresh(): void;
  /** Focus the cell at a row and column index (0-based; the column is clamped to the row). */
  focusCell(row: number, col: number): void;
  /** The cell that has (or last had) focus, or null. */
  activeCell(): HTMLElement | null;
}

/** The instance returned by the `infinite-scroll` mixin. */
export interface InfiniteScrollInstance extends MixinInstance<InfiniteScrollOptions> {
  /** Load now, unless a load is running, there's nothing to load from, or `hasMore()` is false. */
  load(): Promise<void>;
}

/** The instance returned by the `sortable` mixin. */
export interface SortableInstance extends MixinInstance<SortableOptions> {
  /** The `data-id` of each item, in order (`''` for items without one). */
  toArray(): string[];
}

/** The instance returned by the `resizable` mixin. */
export interface ResizableInstance extends MixinInstance<ResizableOptions> {
  /** The element's current size, rounded to whole px. */
  size(): Size;
}

/** The instance returned by the `dropdown` mixin. */
export interface DropdownInstance extends MixinInstance<DropdownOptions> {
  /** The `<select>` it enhances. */
  element: HTMLSelectElement;
  /** Open the list. */
  open(): void;
  /** Close the list; with `restore` (default true) the input shows the selected label again. */
  close(restore?: boolean): void;
  /** Re-read options from the select (call after changing them). */
  refresh(): void;
}

/** The instance returned by the `tooltip` mixin. */
export interface TooltipInstance extends MixinInstance<TooltipOptions> {
  /** Show it now. */
  show(): void;
  /** Hide it. */
  hide(): void;
  /** Change the text. */
  setContent(value: string): void;
}

/** The instance returned by the `context-menu` mixin. */
export interface ContextMenuInstance extends MixinInstance<ContextMenuOptions> {
  /** Open at viewport coordinates, for `target` (default: the host). */
  open(x: number, y: number, target?: HTMLElement): void;
  /** Close it and return focus. */
  close(): void;
  /** Whether it's open. */
  isOpen(): boolean;
}

/** The instance returned by the `listbox` mixin. */
export interface ListboxInstance extends MixinInstance<ListboxOptions> {
  /** Open the list. */
  open(): void;
  /** Close it without picking. */
  close(): void;
  /** Whether it's open. */
  isOpen(): boolean;
  /** The selected value. */
  getValue(): string;
  /** The option that is active (highlighted) while open. */
  getActiveValue(): string | undefined;
  /** Select a value without emitting events. */
  setValue(value: string): void;
}

/**
 * Built-in mixins by name, with their options and instance types. This types
 * `applyMixin(element, name, options)` and `mixinRegistry.get(element, name)`.
 *
 * It's an interface so you can add your own mixins with declaration merging:
 *
 * ```ts
 * declare module 'arethesis' {
 *   interface BuiltInMixins {
 *     autosize: { options: AutosizeOptions; instance: AutosizeInstance };
 *   }
 * }
 * ```
 */
export interface BuiltInMixins {
  draggable: { options: DraggableOptions; instance: DraggableInstance };
  editable: { options: EditableOptions; instance: EditableInstance };
  'grid-navigation': { options: GridNavigationOptions; instance: GridNavigationInstance };
  'infinite-scroll': { options: InfiniteScrollOptions; instance: InfiniteScrollInstance };
  sortable: { options: SortableOptions; instance: SortableInstance };
  resizable: { options: ResizableOptions; instance: ResizableInstance };
  dropdown: { options: DropdownOptions; instance: DropdownInstance };
  tooltip: { options: TooltipOptions; instance: TooltipInstance };
  'context-menu': { options: ContextMenuOptions; instance: ContextMenuInstance };
  listbox: { options: ListboxOptions; instance: ListboxInstance };
  intent: { options: IntentOptions; instance: IntentInstance };
  'selection-menu': { options: SelectionMenuOptions; instance: SelectionMenuInstance };
  'caret-complete': { options: CaretCompleteOptions; instance: CaretCompleteInstance };
}

/** The name of a mixin in {@link BuiltInMixins} (including ones you added). */
export type BuiltInMixinName = keyof BuiltInMixins;

/** The options argument for a mixin: optional unless its options have a required field. */
export type MixinOptionsArg<O> = object extends O ? [options?: O] : [options: O];

// ── Events ─────────────────────────────────────────────────────────────────

/** How `grid:navigate` got to a cell. */
export type GridDirection = 'up' | 'down' | 'left' | 'right' | 'home' | 'end' | 'first' | 'last' | 'click' | 'api' | 'focus';

/** Detail of `editable:start`. */
export interface EditableStartDetail {
  /** The text before editing. */
  value: string;
}

/** Detail of `editable:save`. */
export interface EditableSaveDetail {
  /** The new value. */
  value: string;
  /** The text before editing. */
  previous: string;
}

/** Detail of `editable:error`. */
export interface EditableErrorDetail {
  /** What `onSave` threw or rejected with; a non-`Error` value is wrapped, and kept as `cause`. */
  error: Error;
  /** The value that failed to save. */
  value: string;
}

/** Detail of `grid:navigate`. */
export interface GridNavigateDetail {
  /** The focused cell. */
  cell: HTMLElement;
  /** Its 0-based row index, or -1. */
  row: number;
  /** Its 0-based column index, or -1. */
  col: number;
  /** How focus got there. */
  direction: GridDirection;
}

/** Detail of `grid:edit`. */
export interface GridEditDetail {
  /** The cell to edit. */
  cell: HTMLElement;
  /** What asked for the edit: `'Enter'`, `'F2'`, a typed character, `''` (IME composition) or `'dblclick'`. */
  key?: string;
}

/** Detail of `infinite-scroll:error`. */
export interface InfiniteScrollErrorDetail {
  /** What loading threw or rejected with; a non-`Error` value is wrapped, and kept as `cause`. */
  error: Error;
}

/** Detail of `sortable:start`. */
export interface SortStartDetail {
  /** The item being dragged. */
  item: HTMLElement;
  /** The container it came from. */
  from: HTMLElement;
  /** Its index among the items of `from`. */
  oldIndex: number;
}

/** Detail of `sortable:move`. */
export interface SortMoveDetail {
  /** The item being dragged. */
  item: HTMLElement;
  /** The container it would land in. */
  to: HTMLElement;
  /** The index it would land at. */
  index: number;
}

/** Detail of `dropdown:change`. */
export interface DropdownChangeDetail {
  /** The new value. */
  value: string;
  /** The picked option's text. */
  label: string;
}

/** Detail of `context-menu:select`. */
export interface ContextMenuSelectDetail {
  /** The item's action (or its label). */
  action: string;
  /** The element the menu was opened on. */
  target: HTMLElement;
}

/** Detail of `listbox:change`. */
export interface ListboxChangeDetail {
  /** The new value. */
  value: string;
}

/** Detail of `listbox:commit`. */
export interface ListboxCommitDetail {
  /** The picked value (changed or not). */
  value: string;
  /** How it was picked. Alt+Up is reported as `'Enter'`. */
  key: 'Enter' | 'Tab' | 'click';
  /** Whether Shift was held. */
  shiftKey: boolean;
}

/** Detail of `intent:show` and `intent:commit`. */
export interface IntentDetail<T extends IntentTarget = IntentTarget> {
  /** The target: an element, or a Range with `ranges`. */
  target: T;
  /** How it was shown or committed. */
  via: IntentVia;
}

/** Detail of `intent:cancel`. */
export interface IntentCancelDetail<T extends IntentTarget = IntentTarget> {
  /** The target that was active. */
  target: T;
  /** Why it was cancelled. */
  reason: IntentCancelReason;
}

/** Detail of `selection-menu:open`. */
export interface SelectionMenuOpenDetail {
  /** A copy of the selection. */
  range: Range;
  /** The selected text. */
  text: string;
}

/** Detail of `selection-menu:select`. */
export interface SelectionMenuSelectDetail extends SelectionMenuOpenDetail {
  /** The pressed button's action. */
  action: string;
}

/** Detail of `caret-complete:select`. */
export interface CaretCompleteSelectDetail {
  /** The picked item, as the trigger's `source` gave it. */
  item: CaretItem;
  /** The trigger's character. */
  trigger: string;
}

/** Detail of `caret-complete:error`. */
export interface CaretCompleteErrorDetail {
  /** What the search threw or rejected with; a non-`Error` value is wrapped, and kept as `cause`. */
  error: Error;
  /** The trigger's character. */
  trigger: string;
}

/**
 * The events the built-in mixins dispatch. They bubble, so they're added to
 * `HTMLElementEventMap` and `DocumentEventMap`, and `addEventListener` types
 * `e.detail` for you.
 */
export interface MixinEventMap {
  'draggable:start': CustomEvent<DragDetail>;
  'draggable:move': CustomEvent<DragDetail>;
  'draggable:end': CustomEvent<DragDetail>;
  'editable:start': CustomEvent<EditableStartDetail>;
  'editable:save': CustomEvent<EditableSaveDetail>;
  'editable:cancel': CustomEvent<EmptyDetail>;
  'editable:error': CustomEvent<EditableErrorDetail>;
  'grid:navigate': CustomEvent<GridNavigateDetail>;
  'grid:edit': CustomEvent<GridEditDetail>;
  'infinite-scroll:load': CustomEvent<EmptyDetail>;
  'infinite-scroll:loaded': CustomEvent<EmptyDetail>;
  'infinite-scroll:error': CustomEvent<InfiniteScrollErrorDetail>;
  'sortable:start': CustomEvent<SortStartDetail>;
  'sortable:move': CustomEvent<SortMoveDetail>;
  'sortable:end': CustomEvent<SortDetail>;
  'resizable:start': CustomEvent<Size>;
  'resizable:resize': CustomEvent<Size>;
  'resizable:end': CustomEvent<Size>;
  'dropdown:change': CustomEvent<DropdownChangeDetail>;
  'context-menu:select': CustomEvent<ContextMenuSelectDetail>;
  'listbox:change': CustomEvent<ListboxChangeDetail>;
  'listbox:commit': CustomEvent<ListboxCommitDetail>;
  'listbox:cancel': CustomEvent<EmptyDetail>;
  'intent:show': CustomEvent<IntentDetail>;
  'intent:commit': CustomEvent<IntentDetail>;
  'intent:cancel': CustomEvent<IntentCancelDetail>;
  'selection-menu:open': CustomEvent<SelectionMenuOpenDetail>;
  'selection-menu:select': CustomEvent<SelectionMenuSelectDetail>;
  'selection-menu:close': CustomEvent<EmptyDetail>;
  'caret-complete:select': CustomEvent<CaretCompleteSelectDetail>;
  'caret-complete:error': CustomEvent<CaretCompleteErrorDetail>;
}

declare global {
  // Merged with the DOM's event maps so `addEventListener('sortable:end', e => e.detail…)` is typed.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface HTMLElementEventMap extends MixinEventMap {}
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DocumentEventMap extends MixinEventMap {}
}
