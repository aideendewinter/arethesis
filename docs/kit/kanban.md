# Kanban

`<a-kanban>` is a board of cards in columns. The cards are objects of one type in the store, grouped into columns by a field and ordered by another. Because the board is drawn from the store, a change from anywhere (an SSE update, another tab, an edit elsewhere on the page) shows up on the board.

```ts
import 'arethesis/components/kanban';
```

## Getting started

```html
<a-kanban id="tasks"></a-kanban>
```

```ts
const board = document.querySelector('#tasks');

board.configure({
  type: 'Task',
  list: { type: 'Task', endpoint: 'listTasks' },   // loads the cards
  groupBy: 'status',
  orderField: 'order',
  columns: [
    { value: 'todo', label: 'To do' },
    { value: 'doing', label: 'In progress', limit: 5 },
    { value: 'done', label: 'Done' },
  ],
  card: {
    html: '<p class="ar-kanban__title" data-bind="title"></p><p class="assignee" data-bind="assignee.name"></p>',
    fields: { title: {}, 'assignee.name': {} },
    label: task => `${task.title}, ${task.assignee?.name ?? 'unassigned'}`,
  },
  save: { endpoint: 'updateTask' },        // PATCH /tasks/:id with { status, order }
  create: { endpoint: 'createTask' },      // adds "+ Add a card" to each column
  remove: { endpoint: 'deleteTask' },      // adds Delete to the menu and the Delete key
});
```

Every object of `type` in the store whose `groupBy` field matches a column's `value` is a card in that column, sorted by `orderField`. `list` loads them; leave it out if the cards are already in the store. Use `filter` to show only some:

```ts
board.configure({ ...config, filter: task => task.project === currentProject });
```

## Cards

`card.html` is each card's inner HTML, bound with `card.fields` like any [binding](../binding.md). Without it, a card shows its `title` field. `card.label` gives the card's accessible name (by default its `title`, else its id), and `card.render` runs every time a card renders, to add details the binding can't:

```ts
card: {
  html: '<p class="ar-kanban__title" data-bind="title"></p><time data-bind="due" data-display="relative"></time>',
  fields: { title: {}, due: {} },
  render: (el, task) => el.classList.toggle('is-overdue', task.data.due < Date.now()),
},
```

A card whose change is still being saved has the `data-pending` attribute.

## Moving cards

- **Pointer:** drag a card with a mouse or a finger (a short press starts a touch drag).
- **Keyboard:** focus a card, press Space or Enter to pick it up, Up and Down to move it in its column, Left and Right to move it to the next column, and Space or Enter to drop it. Escape cancels. Each step is announced.
- **Menu:** right-click a card, or press Shift+F10 or the context-menu key, for "Move to …" each column.

Moves are optimistic: the card moves at once, the change is saved in the background, and it goes back (with an announcement and `kanban:move-error`) if the server refuses. While a card's change is pending, it can't be moved again.

A moved card gets an `orderField` value halfway between its new neighbours', so only that card changes. A card moved to an empty column gets 1000, and one moved to an end gets 1000 more or less than its neighbour.

Cancel a move before it happens by calling `preventDefault()` on `kanban:move`:

```ts
board.addEventListener('kanban:move', (e) => {
  if (e.detail.to === 'done' && !canClose(e.detail.id)) e.preventDefault();
});
```

To move a card from code, use `move()`:

```ts
await board.move('42', 'done', Infinity);   // to the end of Done
```

## Column limits

A column's `limit` sets a work-in-progress limit. Its count shows "3 / 5", and the column gets `data-over-limit` when there are more cards than the limit. The limit doesn't block moves; use `kanban:move` for that.

## Adding and deleting cards

With `create`, each column gets a "+ Add a card" button. It opens a title input: Enter (or leaving the input) adds the card, and Escape cancels. The new card's fields are `defaults`, the typed text in `titleField`, its column and an order at the end. It appears at once and keeps its element when the server gives it its real id.

```ts
create: { endpoint: 'createTask' },
titleField: 'title',
defaults: { priority: 'normal', project: currentProject },
```

With `remove`, each card's menu gets Delete, and the Delete key deletes a focused card. Ask first with `beforeDelete`. It takes `confirm()` from [the dialog](dialog.md) directly:

```ts
import { confirm } from 'arethesis/components/dialog';

board.configure({
  ...config,
  remove: { endpoint: 'deleteTask' },
  beforeDelete: task => confirm({ title: `Delete "${task.title}"?`, confirmLabel: 'Delete', danger: true }),
});
```

From code, use `createCard(column, fields)` and `deleteCard(id)`.

## Saving

`save`, `create` and `remove` each take a registered endpoint or a function:

| Option | With an endpoint | As a function |
| --- | --- | --- |
| `save` | `PATCH` to `:id` with `{ [groupBy], [orderField] }` | `(id, changes) => Promise` |
| `create` | `POST` with the new card's fields | `(data) => Promise<created object>` |
| `remove` | `DELETE` to `:id` | `(id) => Promise` |

Pass `method` to use another HTTP method; otherwise it's the endpoint's own method, else the one above. Without `save`, moves only change the store.

```ts
save: (id, changes) => api.patch(`/tasks/${id}`, changes),
```

## Your own menu items

Add items to every card's menu with `menu`. Selecting one emits `kanban:action`:

```ts
board.configure({ ...config, menu: [{ label: 'Assign to me', action: 'assign' }, { label: 'Archive', action: 'archive' }] });
board.on('kanban:action', ({ id, action }) => {
  if (action === 'assign') assign(id, me);
});
```

`menu: false` turns the card menu off, including "Move to …" and Delete. The Delete key still deletes when `remove` is set.

## Accessibility

- Each column is a `<section>` labelled by its heading, with the cards in a `<ul>` labelled by the column name.
- Cards are focusable list items, named by `card.label`.
- Moves, failed moves and deletes are announced. A failed move says where the card went back to.
- Deleting a focused card moves focus to a neighbouring card.
- Re-rendering keeps focus on the card that had it.

## Styling

| Hook | Use |
| --- | --- |
| `.ar-kanban` | The board, a horizontal grid of columns |
| `.ar-kanban__column[data-column]`, `[data-over-limit]` | A column, and one over its limit |
| `.ar-kanban__header`, `.ar-kanban__heading`, `.ar-kanban__count` | The column header |
| `.ar-kanban__cards` | The card list |
| `.ar-kanban__card[data-id]`, `[data-pending]` | A card, and one being saved |
| `.ar-kanban__title` | The default card's title |
| `.ar-kanban__add`, `.ar-kanban__new` | The add button and the title input |
| `.is-sorting`, `[aria-grabbed="true"]` | A card being dragged with a pointer or the keyboard |

## API reference

### Kanban

The `<a-kanban>` element class. Exported from `arethesis/components` and `arethesis/components/kanban`. It extends [Component](../components.md).

```ts
class Kanban extends Component {
  configure<T extends object = DataRecord>(config: KanbanConfig<T>): void;
  readonly config: KanbanConfig<DataRecord> | null;
  cardElement(id: string): HTMLElement | undefined;
  move(id: string, column: string, index: number): Promise<boolean>;
  createCard(column: string, fields: DataRecord): Promise<string | null>;
  deleteCard(id: string): Promise<boolean>;
  orderAt(column: string, index: number, movingId?: string): number;
}
```

| Member | Description |
| --- | --- |
| `configure(config)` | Set up the board, replacing any earlier setup, and load `list` if it isn't loaded. `T` types your callbacks |
| `config` | The current configuration, or `null` |
| `cardElement(id)` | The card element for an id |
| `move(id, column, index)` | Move a card to a column at an index (`Infinity` for the end). Emits `kanban:move` first. Resolves to whether it was saved; `false` if cancelled, pending, unknown, or refused |
| `createCard(column, fields)` | Add a card (needs `create`). Resolves to the new id, or `null` on failure |
| `deleteCard(id)` | Delete a card (needs `remove`), after `beforeDelete`. Resolves to whether it was deleted |
| `orderAt(column, index, movingId?)` | The `orderField` value that places a card at `index` in a column. `movingId` leaves that card out of the count |

Events (bubbling `CustomEvent`s on the element):

| Event | Detail | When |
| --- | --- | --- |
| `kanban:move` | `KanbanMoveDetail`: `{ id: string, from: string, to: string, index: number }` | Before a move. Cancelable: `preventDefault()` puts the card back |
| `kanban:moved` | `KanbanMovedDetail`: `{ id: string, from: string, to: string }` | A move was saved |
| `kanban:move-error` | `KanbanMoveErrorDetail`: `{ id: string, from: string, to: string, error: Error }` | A move failed and was rolled back |
| `kanban:create` | `KanbanCreateDetail`: `{ id: string \| null, data: DataRecord }` | A card was created. `data` is the saved object |
| `kanban:delete` | `KanbanDeleteDetail`: `{ id: string }` | A card was deleted |
| `kanban:error` | `KanbanErrorDetail`: `{ action: 'load' \| 'create' \| 'delete', id?: string, error: Error }` | Loading, creating or deleting failed. `id` is set for deletes |
| `kanban:action` | `KanbanActionDetail`: `{ id: string, action: string }` | One of your `menu` items was chosen |

The detail types are exported from `arethesis/components`, for typed listeners: `board.on<KanbanMoveErrorDetail>('kanban:move-error', ({ error }) => toast(error.message, 'error'))`.

### KanbanConfig

Type exported from `arethesis/components`. `T` is the shape of a card's data. It defaults to `DataRecord` (from `arethesis/core`).

```ts
interface KanbanConfig<T extends object = DataRecord> {
  type: string;
  list?: ListView | ListViewConfig;
  groupBy: string;
  columns: KanbanColumn[];
  orderField?: string;
  filter?: (data: T) => boolean;
  card?: {
    html?: string;
    fields?: BindConfig['fields'];
    label?: (data: T) => string;
    render?: (element: HTMLElement, obj: StoredObject<T>) => void;
  };
  save?: KanbanSaveRequest<T>;
  create?: KanbanCreateRequest<T>;
  titleField?: string;
  defaults?: Partial<T>;
  remove?: KanbanRemoveRequest;
  beforeDelete?: (data: T) => boolean | Promise<boolean>;
  menu?: ContextMenuItem[] | false;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `string` | required | The cards' object type |
| `list` | `ListView \| ListViewConfig` | none | Loaded to fill the store. Leave it out if the cards are already there |
| `groupBy` | `string` | required | The field that says which column a card is in |
| `columns` | `KanbanColumn[]` | required | The columns, in order. Cards matching no column aren't shown |
| `orderField` | `string` | `'order'` | The numeric field cards are sorted by within a column |
| `filter` | `(data: T) => boolean` | none | Show only cards that pass |
| `card.html` | `string` | `<p class="ar-kanban__title" data-bind="title"></p>` | The card's inner HTML |
| `card.fields` | `BindConfig['fields']` | `{ title: {} }` | Field bindings for `card.html` |
| `card.label` | `(data: T) => string` | the `title` field, else the id | The card's accessible name |
| `card.render` | `(element, obj) => void` | none | Called whenever a card renders |
| `save` | `KanbanSaveRequest<T>` | none | Persists moves |
| `create` | `KanbanCreateRequest<T>` | none | Enables adding cards |
| `titleField` | `string` | `'title'` | The field the typed title goes into |
| `defaults` | `Partial<T>` | none | Fields every new card starts with |
| `remove` | `KanbanRemoveRequest` | none | Enables deleting cards |
| `beforeDelete` | `(data: T) => boolean \| Promise<boolean>` | none | Asked before a delete. Return `false` to keep the card |
| `menu` | `ContextMenuItem[] \| false` | `[]` | Extra card menu items, or `false` for no menu |

A `ContextMenuItem` is `{ label?, action?, shortcut?, disabled?, danger?, separator? }` (see [mixins](../mixins.md)).

### KanbanSaveRequest, KanbanCreateRequest, KanbanRemoveRequest

How `save`, `create` and `remove` reach the server: a registered endpoint, or your own function. Types exported from `arethesis/components`.

```ts
interface KanbanEndpoint {
  endpoint: string;
  method?: HttpMethod;
}

type KanbanSaveRequest<T extends object = DataRecord> =
  KanbanEndpoint | ((id: string, changes: Partial<T>) => Promise<T | void>);
type KanbanCreateRequest<T extends object = DataRecord> =
  KanbanEndpoint | ((data: Partial<T>) => Promise<T>);
type KanbanRemoveRequest =
  KanbanEndpoint | ((id: string) => Promise<ResponseData | void>);
```

| Type | With an endpoint | As a function |
| --- | --- | --- |
| `KanbanSaveRequest<T>` | `PATCH` (or `method`, or the endpoint's method) to `:id` with the changed fields | Resolves to the saved object, merged into the store, or nothing |
| `KanbanCreateRequest<T>` | `POST` with the new card's fields | Resolves to the created object, with its real id |
| `KanbanRemoveRequest` | `DELETE` to `:id` | What it resolves to is ignored |

`HttpMethod` and `ResponseData` are exported from `arethesis/core` (see [HTTP](../http.md)).

### KanbanColumn

Type exported from `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | required | The `groupBy` value of cards in this column |
| `label` | `string` | required | The heading, and the name in "Move to …" and announcements |
| `limit` | `number` | none | A work-in-progress limit. The count shows "3 / 5" and the column gets `data-over-limit` past it |
