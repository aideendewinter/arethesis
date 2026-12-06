# Data

The data layer has four parts. The **ObjectStore** holds every object once, under `type:id`. **List views** hold ordered ids for one query, plus pagination. The **optimistic update manager** applies edits right away and rolls them back if the server says no. The **persistence manager** saves the store to IndexedDB so it survives a page load.

You rarely create any of these yourself. The app object has one of each: `app.store`, `app.listViews`, `app.optimistic` and `app.persistence`. See [Configuration](configuration.md) for the app object and [Core concepts](concepts.md) for the big picture.

## Store objects

```ts
const store = app.store;

store.upsert('Person', 42, { id: 42, name: 'Alice' });  // create
store.upsert('Person', 42, { role: 'Engineer' });       // shallow merge
store.get('Person', 42);       // { id, type, data, version, lastUpdated, sources, status }
store.getData('Person', 42);   // { id: 42, name: 'Alice', role: 'Engineer' }
store.getByType('Person');     // every Person, with metadata
store.query('Person', p => p.role === 'Engineer'); // matching data
store.delete('Person', 42);
```

Ids are always stored as strings. `store.get('Person', 42)` and `store.get('Person', '42')` read the same object.

Each stored object is wrapped with metadata: a `version` that goes up on every write, `lastUpdated`, the `sources` that have contributed data (`'api'`, `'sse'`, `'indexeddb'`, ...), and a `status`.

Most writes come from elsewhere: endpoints write what they fetch, SSE and Web PubSub messages write or invalidate, and optimistic edits write before the server answers. You write to the store directly for local-only data or data you fetched yourself.

### Typing your data

Store methods take the data's type as a generic, defaulting to `DataRecord` (field names to `DataValue`s: JSON values plus `undefined`, dates and files). Both types are exported from `arethesis/core`.

```ts
type Person = { id: number; name: string; role?: string };

const person = store.getData<Person>('Person', 42); // Person | undefined
store.subscribe<Person>('Person', 42, obj => console.log(obj?.data.name));
const engineers = store.query<Person>('Person', p => p.role === 'Engineer');
```

Declare data shapes with `type` rather than `interface` when you want to pass them where a `DataRecord` is expected (a component's `onItemRender(element, obj: StoredObject)`, for example). TypeScript lets a `type` object match `DataRecord`'s index signature, but not an `interface`, so `obj.data as Person` only compiles for the `type` form.

### Many at once

`upsertMany()` reads each id from the type's `idField` and notifies subscribers once per object, after every write is applied:

```ts
const ids = store.upsertMany('Person', [
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
]);
// ['1', '2']
```

Items without an id are skipped. For other kinds of writes, wrap them in `batch()`:

```ts
store.batch(() => {
  store.upsert('Team', 'core', { name: 'Core' });
  store.delete('Person', 3);
  store.invalidate('Person', 4);
});
// Subscribers hear about all three now.
```

Inside a batch, each object gets at most one notification. An update or delete replaces an earlier invalidate.

## Define types

A type config tells the store how to identify, merge, expire and persist objects of that type.

```ts
defineType({
  name: 'Person',
  idField: 'uuid',            // default 'id'
  defaultMerge: 'shallow',    // 'replace' | 'shallow' | 'deep' | custom function
  ttl: 5 * 60_000,            // objects older than this read as 'stale'
  versionField: 'updatedAt',  // ignore incoming data older than what's stored
  persist: true,              // save to IndexedDB (default true)
  endpoint: 'getPerson',      // refetch a bound object when it goes stale
});
```

You don't need to define a type to use it. Undefined types use `idField: 'id'`, shallow merging, no TTL and persistence on.

### Merging

When data arrives for an object that already exists, the store merges it:

| Strategy | Result |
| --- | --- |
| `'shallow'` (default) | `{ ...existing, ...incoming }` |
| `'deep'` | Plain objects merge recursively. Arrays and other values replace |
| `'replace'` | Incoming data wins entirely |
| function | Whatever `(existing, incoming, context) => merged` returns |

Shallow merging is why a list endpoint that returns three fields and a detail endpoint that returns thirty build up the same object instead of overwriting each other. The built-in strategies drop `__proto__`, `constructor` and `prototype` keys from incoming data: `deep` at every level, the others at the top level. A custom function's result gets the same top-level cleaning; clean nested objects yourself if it copies untrusted keys into them.

A custom merge gets a context with the `source`, the stored `existingVersion`, the `type` and the `id`:

```ts
defineType({
  name: 'Doc',
  defaultMerge: (existing, incoming, { source }) =>
    source === 'sse' ? { ...existing, ...incoming, live: true } : incoming,
});
```

`existing` and `incoming` are `DataRecord`s, and the function returns one.

Override the strategy for one write with `store.upsert(type, id, data, { merge: 'replace' })`.

### Rejecting stale data

With `versionField`, the store compares the incoming value with the stored one and skips writes that are older. Values can be numbers or ISO date strings. If either value is missing or can't be parsed, the write goes through.

```ts
defineType({ name: 'Task', versionField: 'updatedAt' });

store.upsert('Task', 1, { id: 1, title: 'New', updatedAt: '2026-03-02T10:00:00Z' });
store.upsert('Task', 1, { id: 1, title: 'Old', updatedAt: '2026-03-01T10:00:00Z' }); // skipped
store.upsert('Task', 1, { id: 1, title: 'Mine' }, { force: true });                    // written
```

### Status and TTL

Each object has a `status`:

| Status | Meaning |
| --- | --- |
| `fresh` | Recently fetched or written |
| `stale` | Invalidated, or older than the type's `ttl`. Should be refetched |
| `updating` | A refetch is in flight |
| `error` | The last refetch failed |

Every write sets the status back to `fresh`. TTL is checked when you read: an object past its TTL comes back from `get()`, `getByType()` or `getAll()` marked `stale`, but nothing is notified when the time passes. `invalidate()` marks an object stale and does notify.

Components show the status with `data-stale` and `data-updating` attributes, so you can style refreshes. When a bound object is invalidated and its type has an `endpoint`, the component refetches it.

## Subscribe to changes

```ts
const off = store.subscribe('Person', 42, (obj, event) => {
  if (event === 'delete') return removeCard();
  render(obj!.data);
});

store.subscribeToType('Person', (obj, event) => console.log(event, obj?.id));

off();
```

The event is `'update'`, `'delete'` or `'invalidate'`. For deletes, `obj` is `null`. Status changes through `setStatus()` arrive as `'update'`. A subscriber that throws is logged and doesn't stop the others.

`subscriberCount(type, id)` tells you whether anything is showing an object, which helps decide whether it's worth refetching.

## List views

A list view is an ordered list of ids for one query, plus pagination state. The objects themselves live in the store.

```ts
const view = app.list({
  type: 'Person',
  endpoint: 'listPeople',
  filters: { team: 'core' },                   // sent as query params
  sort: [{ field: 'name', direction: 'asc' }], // sent as sort=name:asc
  pageSize: 50,                                // sent as limit=50
});

await app.listViews.load(view);      // first page
await app.listViews.loadMore(view);  // next page, using view.nextCursor
await app.listViews.refresh(view);   // reload from the first page

const people = view.ids.map(id => app.store.getData('Person', id));
```

`app.list(config)` is the same as `app.listViews.getOrCreate(config)`. The parameter names (`limit`, `cursor`, `sort`) and the response fields come from the endpoint's `pagination` config. See [HTTP](http.md).

### Shared views

A view's id is computed from its type, endpoint, filters, sort and page size, so two components asking for the same query get the same view object and share requests. Key order in `filters` doesn't matter. Give a view an explicit `id` to name it yourself.

```ts
const a = app.list({ type: 'Person', endpoint: 'listPeople', filters: { team: 'core', active: true } });
const b = app.list({ type: 'Person', endpoint: 'listPeople', filters: { active: true, team: 'core' } });
a === b; // true
```

### Loading

`status` moves through `idle`, `loading`, `loaded`, `loading-more`, `error` and `stale`.

- Concurrent `load()` calls share one request. So do concurrent `loadMore()` calls.
- Starting a `load()` or `refresh()` aborts a pending `loadMore()`.
- `loadMore()` does nothing until the first page has loaded, when there are no more pages, or while a page is loading. `canLoadMore(viewId)` tells you which.
- If a load fails, `status` becomes `'error'`, `view.error` holds the error, and the promise rejects.
- Pages are deduplicated: ids already in the view are skipped when a page is appended.

### Watching a view

```ts
const off = app.listViews.subscribe(view.id, v => {
  renderRows(v.ids);
  moreButton.hidden = !v.hasMore;
  spinner.hidden = v.status !== 'loading-more';
});
```

Components that bind a view subscribe for you. See [Components](components.md).

### Filters and sort

`update()` changes the filters or sort, clears the ids and reloads from the first page:

```ts
await app.listViews.update(view.id, { filters: { team: 'web' } });
await app.listViews.update(view.id, { sort: [{ field: 'createdAt', direction: 'desc' }] });
```

The view keeps its original id, so later `getOrCreate()` calls with the old config still find it.

### Invalidation

`invalidate(viewId)` marks a view stale. If anything is subscribed to it, it refetches on the next microtask. `invalidateByType(type)` does this for every view of a type. SSE and Web PubSub invalidation messages call it for you, so lists on screen stay current. See [Real-time](realtime.md).

### Editing the ids

For local changes, such as drag-and-drop reordering or an item you just created, edit the ids directly. Subscribers are notified.

```ts
app.listViews.move(view.id, '42', 0);               // move to the top
app.listViews.optimisticAdd(view.id, '99', 'end');  // insert
app.listViews.optimisticRemove(view.id, '13');      // remove, returns the old index
```

`optimisticAdd` and `optimisticRemove` keep `totalCount` in step when it's known.

## Optimistic updates

The optimistic manager changes the store right away, calls your API function, and then commits or rolls back.

```ts
await app.optimistic.update('Task', 7, { done: true },
  () => app.request({ url: '/tasks/:id', method: 'PATCH', params: { id: 7 }, body: { done: true } }));

await app.optimistic.create('Task', { title: 'New' },
  () => app.request({ url: '/tasks', method: 'POST', body: { title: 'New' } }),
  { views: [view.id], position: 'start' });

await app.optimistic.delete('Task', 7,
  () => app.request({ url: '/tasks/:id', method: 'DELETE', params: { id: 7 } }));
```

Each call resolves with what your API function returned, or rejects with its error after rolling back.

- **update** merges the changes into the object at once. If the API returns a plain object, it's merged into the stored object. The object must already be in the store.
- **create** stores the object under a temporary id (`temp_...`) and inserts it into the views you list. When the API returns the created object, its id (read with the type's `idField`) replaces the temporary one in the store and in every view of that type. If the response has no id, the temporary id stays.
- **delete** removes the object from the store and from every view of its type. If the API fails, the object comes back at its original position in each view.

Rollbacks are **field-level**. An update only restores the fields it changed, and only if they still hold the value it wrote. Two overlapping edits to different fields of the same object can't undo each other, and a newer value from the server isn't overwritten.

Optimistic updates and creates aren't saved to IndexedDB until the server confirms them. An optimistic delete removes the object from IndexedDB at once, and a rollback saves it again.

### Feedback

```ts
app.optimistic.on('start', op => markSaving(op.type, op.objectId));
app.optimistic.on('commit', op => markSaved(op.type, op.resultId ?? op.objectId));
app.optimistic.on('rollback', op => toast(`Couldn't save: ${op.error?.message}`));

window.addEventListener('beforeunload', e => {
  if (app.optimistic.hasPending()) e.preventDefault();
});
```

`isPending(type, id)` tells you whether one object has an operation in flight.

## Persistence

Persistence is on by default. Every object of a type with `persist !== false` is written to IndexedDB in batches, and restored into the store on the next page load with the `indexeddb` source. Restored objects keep their `lastUpdated`, so a type's TTL marks old ones stale and they refetch when shown.

```ts
await app.init({ persistence: { dbName: 'my-app', maxAge: 24 * 3600_000 } });
await app.init({ persistence: false }); // off
```

Objects already in memory win over saved ones. Saved objects older than `maxAge` are deleted when the app loads.

If IndexedDB is unavailable or never answers (some private modes and sandboxes), persistence switches itself off, `app.persistence` stays `null`, and the app keeps working. `app.logout()` clears both the store and IndexedDB.

Some data shouldn't sit on disk. Turn it off per type:

```ts
defineType({ name: 'Payment', persist: false });
```

Define the type before `init()` (with `defineType()` or the `types` option). If objects of that type were saved before you turned persistence off for it, `init()` deletes them from IndexedDB instead of loading them.

Objects that can't be cloned into IndexedDB (functions, DOM nodes) are skipped with a warning.

## API reference

Everything below is exported from `arethesis` and `arethesis/core`. Types are type-only exports.

### ObjectStore

```ts
class ObjectStore {
  registerType(config: TypeConfig): void;
  getTypeConfig(type: string): ResolvedTypeConfig;
  getId(type: string, data: unknown): string | undefined; // any value; read with the type's idField

  get<T = DataRecord>(type: string, id: string | number): StoredObject<T> | undefined;
  getData<T = DataRecord>(type: string, id: string | number): T | undefined;
  has(type: string, id: string | number): boolean;
  isStale(type: string, id: string | number): boolean;
  getByType<T = DataRecord>(type: string): StoredObject<T>[];
  query<T = DataRecord>(type: string, predicate?: (data: T) => boolean): T[];
  getAll(): StoredObject[];
  readonly size: number;

  upsert<T = DataRecord>(type: string, id: string | number, data: T, options?: UpsertOptions): StoredObject<T>;
  upsertMany<T = DataRecord>(type: string, items: T[], options?: UpsertOptions): string[];
  delete(type: string, id: string | number, silent?: boolean): boolean;
  invalidate(type: string, id: string | number): void;
  invalidateByType(type: string): void;
  setStatus(type: string, id: string | number, status: ObjectStatus): void;
  clear(): void;
  batch(fn: () => void): void;

  subscribe<T = DataRecord>(type: string, id: string | number, callback: Subscriber<T>): () => void;
  subscribeToType<T = DataRecord>(type: string, callback: Subscriber<T>): () => void;
  subscriberCount(type: string, id: string | number): number;

  hydrate<T>(obj: StoredObject<T>): void;
  setPersistence(hooks: PersistenceHooks | null): void;
}
```

The normalized, reactive object cache. The app's store is `app.store`.

| Method | Description |
| --- | --- |
| `registerType(config)` | Register or replace a type's config. `defineType()` calls this |
| `getTypeConfig(type)` | The type's config with defaults filled in (`idField: 'id'`, `defaultMerge: 'shallow'`, `persist: true`), as a `ResolvedTypeConfig`: a `TypeConfig` whose `name`, `idField`, `defaultMerge` and `persist` are always set. Works for unregistered types too |
| `getId(type, data)` | Read an id from data with the type's `idField` (a dot path works), as a string. `undefined` if missing |
| `get(type, id)` | The stored object with metadata, or `undefined`. Applies the TTL |
| `getData(type, id)` | Just the data, or `undefined` |
| `has(type, id)` | Whether the object exists |
| `isStale(type, id)` | `true` if the object is missing, `stale` (including past its TTL) or `error` |
| `getByType(type)` | Every object of a type, in insertion order. Applies the TTL |
| `query(type, predicate?)` | Data of every object of a type that matches. Without a predicate, all of them |
| `getAll()` | Every stored object. Applies the TTL |
| `size` | Number of stored objects |
| `upsert(type, id, data, options?)` | Create or merge an object and notify with `'update'`. Returns the stored object, or the existing one if `versionField` rejected the write |
| `upsertMany(type, items, options?)` | Upsert items by their `idField` inside a batch. Returns the ids written, in order |
| `delete(type, id, silent?)` | Remove an object and notify with `'delete'` unless `silent` (default `false`). Returns `false` if it didn't exist |
| `invalidate(type, id)` | Mark an object `stale` and notify with `'invalidate'` |
| `invalidateByType(type)` | Invalidate every object of a type, in one batch |
| `setStatus(type, id, status)` | Set an object's status and notify with `'update'`. Does nothing if unchanged |
| `clear()` | Remove every object, notify each with `'delete'` and clear persistence. Subscriptions stay |
| `batch(fn)` | Run `fn` and deliver notifications once at the end. Batches nest |
| `subscribe(type, id, callback)` | Listen to one object. Returns an unsubscribe function |
| `subscribeToType(type, callback)` | Listen to every object of a type. Returns an unsubscribe function |
| `subscriberCount(type, id)` | Number of per-object subscribers (type subscribers aren't counted) |
| `hydrate(obj)` | Restore a saved object without notifying or re-saving. Skipped if the object is already in memory or its type has `persist: false`. Adds the `'indexeddb'` source |
| `setPersistence(hooks)` | Connect a storage backend, or `null` to disconnect. `init()` does this |

### UpsertOptions

```ts
interface UpsertOptions {
  merge?: MergeStrategy;
  source?: string;
  silent?: boolean;
  force?: boolean;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `merge` | `MergeStrategy` | the type's `defaultMerge` | Merge strategy for this write |
| `source` | `string` | `'api'` | Tag added to the object's `sources`. Writes tagged `'optimistic'` aren't persisted |
| `silent` | `boolean` | `false` | Skip subscriber notifications |
| `force` | `boolean` | `false` | Write even if `versionField` says the incoming data is older |

### TypeConfig

```ts
interface TypeConfig {
  name: string;
  idField?: string;
  defaultMerge?: MergeStrategy;
  ttl?: number;
  persist?: boolean;
  versionField?: string;
  endpoint?: string;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | required | Type name, such as `'Person'` |
| `idField` | `string` | `'id'` | Field holding the id. A dot path such as `'meta.id'` works |
| `defaultMerge` | `MergeStrategy` | `'shallow'` | How incoming data combines with stored data |
| `ttl` | `number` | none | Milliseconds after the last write when an object reads as `stale` |
| `persist` | `boolean` | `true` | Save objects of this type to IndexedDB |
| `versionField` | `string` | none | Field with a number or ISO timestamp. Incoming data with an older value is ignored |
| `endpoint` | `string` | none | Name of an endpoint that fetches one object by `:id`. Bound components use it to refetch stale objects |

### StoredObject

```ts
interface StoredObject<T = DataRecord> {
  id: string;
  type: string;
  data: T;
  version: number;
  lastUpdated: number;
  sources: Set<string>;
  status: ObjectStatus;
}
```

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Object id, always a string |
| `type` | `string` | Type name |
| `data` | `T` | The object's data |
| `version` | `number` | Starts at 1 and goes up on every write |
| `lastUpdated` | `number` | Time of the last write, in milliseconds since the epoch |
| `sources` | `Set<string>` | Every source that has written to the object, such as `'api'`, `'sse'`, `'optimistic'`, `'indexeddb'` |
| `status` | `ObjectStatus` | Freshness |

### ObjectStatus

```ts
type ObjectStatus = 'fresh' | 'stale' | 'updating' | 'error';
```

See "Status and TTL" above.

### MergeStrategy, MergeFunction, MergeContext

```ts
type MergeStrategy = 'replace' | 'shallow' | 'deep' | MergeFunction;
type MergeFunction<T = DataRecord> = (existing: T, incoming: T, context: MergeContext) => T;

interface MergeContext {
  source: string;
  existingVersion: number;
  type: string;
  id: string;
}
```

| Field | Type | Description |
| --- | --- | --- |
| `source` | `string` | Where the incoming data came from (`'api'`, `'sse'`, `'optimistic'`, ...) |
| `existingVersion` | `number` | `version` of the stored object |
| `type` | `string` | Object type |
| `id` | `string` | Object id |

### SubscriptionEvent, Subscriber

```ts
type SubscriptionEvent = 'update' | 'delete' | 'invalidate';
type Subscriber<T = DataRecord> = (obj: StoredObject<T> | null, event: SubscriptionEvent) => void;
```

`obj` is `null` for `'delete'`.

### ObjectRef

```ts
interface ObjectRef {
  type: string;
  id: string | number;
}
```

A reference to one stored object. Components accept one in `bind()`. See [Components](components.md).

### PersistenceHooks

```ts
interface PersistenceHooks {
  save(obj: StoredObject): void;
  remove(type: string, id: string): void;
  clear(): void;
}
```

The backend the store writes through to, set with `store.setPersistence()`. `init()` connects these to `app.persistence`. You only need this to plug in a different storage backend.

| Method | Called when |
| --- | --- |
| `save(obj)` | After a write, unless the type has `persist: false` or the source is `'optimistic'` |
| `remove(type, id)` | After a delete |
| `clear()` | After `store.clear()` |

### ListViewRegistry

```ts
class ListViewRegistry {
  static computeId(config: ListViewConfig): string;
  setLoader(loader: ListViewLoader | null): void;

  getOrCreate(config: ListViewConfig): ListView;
  get(viewId: string): ListView | undefined;
  has(viewId: string): boolean;
  getAll(): ListView[];
  getByType(type: string): ListView[];

  load(view: ListView | string): Promise<void>;
  loadMore(view: ListView | string): Promise<void>;
  refresh(view: ListView | string): Promise<void>;
  isLoading(viewId: string): boolean;
  canLoadMore(viewId: string): boolean;
  getNextCursor(viewId: string): string | null;
  update(viewId: string, changes: { filters?: ListFilters; sort?: SortConfig[] }): Promise<void>;

  populate(viewId: string, ids: string[], page?: PageInfo): void;
  appendPage(viewId: string, ids: string[], page?: PageInfo): void;
  setLoading(viewId: string, isLoadingMore?: boolean): void;
  setError(viewId: string, error: Error): void;

  optimisticAdd(viewId: string, id: string, position?: 'start' | 'end' | number): boolean;
  optimisticRemove(viewId: string, id: string): number;
  move(viewId: string, id: string, toIndex: number): void;
  replaceId(type: string, tempId: string, realId: string): void;
  removeFromAll(type: string, id: string): Map<string, number>;

  invalidate(viewId: string): void;
  invalidateByType(type: string): void;
  reset(viewId: string): void;
  delete(viewId: string): void;
  clear(): void;

  subscribe(viewId: string, callback: ListViewSubscriber): () => void;
}
```

Every list view in the app. The app's registry is `app.listViews`. Methods that take `view: ListView | string` accept the view or its id.

| Method | Description |
| --- | --- |
| `computeId(config)` | Static. The id a config maps to: `config.id`, or one built from type, endpoint, filters, sort and page size |
| `setLoader(loader)` | Set the function that fetches pages. The app sets one that calls the view's endpoint |
| `getOrCreate(config)` | The view for this config, created if needed |
| `get(viewId)` | A view by id, or `undefined` |
| `has(viewId)` | Whether a view exists |
| `getAll()` | Every view |
| `getByType(type)` | Every view of a type |
| `load(view)` | Load the first page. Concurrent calls share one request; aborts a pending `loadMore`. Rejects if there's no loader |
| `loadMore(view)` | Load the next page if `canLoadMore`. Otherwise returns the in-flight request, or resolves at once |
| `refresh(view)` | Reload the first page, aborting any request in flight |
| `isLoading(viewId)` | Whether a request is in flight |
| `canLoadMore(viewId)` | `true` if there are more pages, the first page has loaded and nothing is loading |
| `getNextCursor(viewId)` | The next-page cursor, or `null` |
| `update(viewId, changes)` | Replace filters and/or sort, clear the ids and refresh. Without a loader, it only clears and notifies |
| `populate(viewId, ids, page?)` | Replace the ids with a first page (deduplicated), apply `page`, set `loaded` and notify |
| `appendPage(viewId, ids, page?)` | Append ids not already in the view, apply `page`, set `loaded` and notify |
| `setLoading(viewId, isLoadingMore?)` | Set `loading` (or `loading-more`) and notify |
| `setError(viewId, error)` | Set `error`, store the error and notify |
| `optimisticAdd(viewId, id, position?)` | Insert an id at `'start'` (default), `'end'` or an index. Returns `false` if it's already there. Bumps `totalCount` |
| `optimisticRemove(viewId, id)` | Remove an id. Returns its old index, or `-1`. Lowers `totalCount` |
| `move(viewId, id, toIndex)` | Move an id to a new index |
| `replaceId(type, tempId, realId)` | Swap a temporary id for a real one in every view of a type, dropping any existing copy of the real id |
| `removeFromAll(type, id)` | Remove an id from every view of a type. Returns the old index by view id |
| `invalidate(viewId)` | Mark the view `stale`. If it has subscribers and a loader, it refreshes on the next microtask |
| `invalidateByType(type)` | Invalidate every view of a type |
| `reset(viewId)` | Abort any request and clear ids, cursor, `totalCount` and error. Status goes back to `idle` |
| `delete(viewId)` | Abort any request and remove the view and its subscribers |
| `clear()` | Reset every view. Views and subscriptions stay |
| `subscribe(viewId, callback)` | Call `callback(view)` on every change. Returns an unsubscribe function |

### ListViewConfig

```ts
interface ListViewConfig {
  id?: string;
  type: string;
  endpoint?: string;
  filters?: ListFilters;
  sort?: SortConfig[];
  pageSize?: number;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | computed | Explicit view id |
| `type` | `string` | required | Object type of the items |
| `endpoint` | `string` | none | Name of the list endpoint that loads pages. Loading a view without one fails |
| `filters` | `ListFilters` | `{}` | Sent to the endpoint as query parameters |
| `sort` | `SortConfig[]` | `[]` | Sent as `sort=field:dir,field2:dir` |
| `pageSize` | `number` | `50` | Items per page, sent as `limit` |

### ListView

```ts
interface ListView {
  readonly id: string;
  type: string;
  endpoint?: string;
  filters: ListFilters;
  sort: SortConfig[];
  pageSize: number;
  ids: string[];
  nextCursor: string | null;
  totalCount?: number;
  hasMore: boolean;
  status: ListViewStatus;
  error?: Error;
  lastFetched?: number;
}
```

A view's state. Read it freely; change it through the registry so subscribers hear about it.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | The view id |
| `type` | `string` | Object type of the items |
| `endpoint` | `string` | List endpoint name |
| `filters` | `ListFilters` | Current filters |
| `sort` | `SortConfig[]` | Current sort |
| `pageSize` | `number` | Items per page |
| `ids` | `string[]` | Ordered ids of objects in the store |
| `nextCursor` | `string \| null` | Cursor for the next page |
| `totalCount` | `number` | Total items, if the server reports it |
| `hasMore` | `boolean` | Whether another page exists. `true` until a page says otherwise |
| `status` | `ListViewStatus` | Lifecycle state |
| `error` | `Error` | The last load error, while `status` is `'error'` |
| `lastFetched` | `number` | When the first page last loaded, in milliseconds since the epoch |

### ListViewStatus

```ts
type ListViewStatus = 'idle' | 'loading' | 'loaded' | 'loading-more' | 'error' | 'stale';
```

| Status | Meaning |
| --- | --- |
| `idle` | Never loaded, or reset |
| `loading` | First page in flight |
| `loaded` | A page arrived |
| `loading-more` | Next page in flight |
| `error` | The last load failed |
| `stale` | Invalidated; a refetch is due |

### ListFilters

```ts
type ListFilters = Params; // Record<string, ParamValue>
type ParamValue = string | number | boolean | Date | null | undefined | Array<string | number | boolean>;
```

A list view's filters, sent as query parameters. `undefined` and `null` values are left out. Same as the HTTP client's `Params`; see [HTTP](http.md).

### SortConfig

```ts
interface SortConfig {
  field: string;
  direction: 'asc' | 'desc';
}
```

### PageInfo

```ts
interface PageInfo {
  nextCursor?: string | null;
  hasMore?: boolean;
  totalCount?: number;
}
```

Pagination details for a loaded page.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `nextCursor` | `string \| null` | `null` | Cursor for the next page |
| `hasMore` | `boolean` | `nextCursor !== null` | Whether there's another page |
| `totalCount` | `number` | unchanged | Total number of items |

### ListViewSubscriber, ListViewLoader

```ts
type ListViewSubscriber = (view: ListView) => void;

type ListViewLoader = (
  view: ListView,
  options: { append: boolean; signal?: AbortSignal }
) => Promise<{ ids: string[]; page: PageInfo }>;
```

A loader fetches one page: the first page when `append` is `false`, the page after `view.nextCursor` when it's `true`. It should stop when `signal` aborts. The app installs a loader that calls `app.http.loadListView()`. `setLoader()` replaces it for every view, so use it when all your lists come from somewhere else, such as a local database:

```ts
app.listViews.setLoader(async (view, { append, signal }) => {
  const offset = append ? view.ids.length : 0;
  const rows = await localQuery(view.type, view.filters, offset, view.pageSize, signal); // your own data source
  app.store.upsertMany(view.type, rows);
  return { ids: rows.map(r => String(r.id)), page: { hasMore: rows.length === view.pageSize } };
});
```

### OptimisticUpdateManager

```ts
class OptimisticUpdateManager extends Emitter<OptimisticEvents> {
  constructor(store: ObjectStore, listViews: ListViewRegistry);
  update<T extends object = DataRecord>(type: string, id: string | number, changes: Partial<T>, apiCall: () => Promise<T | void>): Promise<T | void>;
  create<T extends object = DataRecord>(type: string, data: T, apiCall: () => Promise<T>, options?: CreateOptions): Promise<T>;
  delete<R = void>(type: string, id: string | number, apiCall: () => Promise<R>): Promise<void>;
  generateTempId(): string;
  isPending(type: string, id: string | number): boolean;
  hasPending(): boolean;
  readonly pendingCount: number;
}
```

Optimistic writes with rollback. The app's manager is `app.optimistic`.

| Method | Description |
| --- | --- |
| `update(type, id, changes, apiCall)` | Merge `changes` now, then call `apiCall`. A plain-object result is merged into the store. On failure, restore the changed fields that still hold this operation's values, and rethrow. Throws before calling the API if the object isn't in the store |
| `create(type, data, apiCall, options?)` | Store `data` under a temporary id and add it to `options.views`, then call `apiCall`. The result replaces the object under its real id everywhere. On failure, remove it from the store and every view, and rethrow |
| `delete(type, id, apiCall)` | Remove the object from the store and every view of its type, then call `apiCall`. On failure, restore it and its positions, and rethrow. Throws before calling the API if the object isn't in the store |
| `generateTempId()` | A new temporary id: `temp_<time>_<random>` |
| `isPending(type, id)` | Whether the object has an operation in flight |
| `hasPending()` | Whether any operation is in flight |
| `pendingCount` | Number of operations in flight |
| `on`, `once`, `off` | Listen to the events below. `on` and `once` return an unsubscribe function |

| Event | Payload | When |
| --- | --- | --- |
| `start` | `OptimisticEvent` | The local change was applied and the API call is about to start |
| `commit` | `OptimisticEvent` | The API call succeeded. For creates, `resultId` is the real id |
| `rollback` | `OptimisticEvent` | The API call failed and the change was undone. `error` holds the error |

### CreateOptions

```ts
interface CreateOptions {
  tempId?: string;
  views?: string[];
  position?: 'start' | 'end' | number;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `tempId` | `string` | generated | Temporary id to use until the server responds |
| `views` | `string[]` | `[]` | List view ids to insert the new object into |
| `position` | `'start' \| 'end' \| number` | `'start'` | Where to insert it |

### OptimisticEvents

```ts
interface OptimisticEvents {
  start: OptimisticEvent;
  commit: OptimisticEvent;
  rollback: OptimisticEvent;
}
```

The event map of `OptimisticUpdateManager`. See the events table in [OptimisticUpdateManager](#optimisticupdatemanager).

### OptimisticEvent, OptimisticKind

```ts
type OptimisticKind = 'update' | 'create' | 'delete';

interface OptimisticEvent {
  id: string;
  kind: OptimisticKind;
  type: string;
  objectId: string;
  error?: Error;
  resultId?: string;
}
```

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Operation id, such as `'op_3'` |
| `kind` | `OptimisticKind` | `'update'`, `'create'` or `'delete'` |
| `type` | `string` | Object type |
| `objectId` | `string` | Object id. For creates, the temporary id |
| `error` | `Error` | On `rollback`: the error the API call threw, usually an `HttpError`. Anything thrown that isn't an `Error` is wrapped in one, with the original value as `cause` |
| `resultId` | `string` | On a create's `commit`: the id the server assigned |

### PersistenceManager

```ts
class PersistenceManager {
  constructor(options?: PersistenceOptions);
  static isSupported(): boolean;
  readonly dbName: string;
  readonly available: boolean;

  open(): Promise<IDBDatabase | null>;
  save(obj: StoredObject): void;
  delete(type: string, id: string): void;
  flush(): Promise<void>;

  load<T = DataRecord>(type: string, id: string): Promise<StoredObject<T> | null>;
  loadAll(): Promise<StoredObject[]>;
  loadByType<T = DataRecord>(type: string): Promise<StoredObject<T>[]>;
  count(): Promise<number>;

  clear(): Promise<void>;
  close(): Promise<void>;
  deleteDatabase(): Promise<void>;
}
```

IndexedDB storage for stored objects. `init()` creates one at `app.persistence` and connects it to the store, so you rarely call it directly. If IndexedDB is missing or fails to open, every method becomes a no-op and reads return nothing.

| Member | Description |
| --- | --- |
| `isSupported()` | Static. Whether IndexedDB exists in this environment |
| `dbName` | The database name |
| `available` | `false` once opening the database has failed or timed out |
| `open()` | Open the database (once). Resolves to `null` and sets `available` to `false` on failure or after `openTimeout` |
| `save(obj)` | Queue a write. Writes are flushed together after `flushDelay` |
| `delete(type, id)` | Queue a removal |
| `flush()` | Write everything queued now. Resolves when the transaction completes |
| `load(type, id)` | One object, or `null` if missing or older than `maxAge` |
| `loadAll()` | Every object. Deletes those older than `maxAge` |
| `loadByType(type)` | Every object of a type, skipping those older than `maxAge` |
| `count()` | Number of saved objects, including expired ones not yet deleted |
| `clear()` | Discard queued writes and delete every saved object |
| `close()` | Flush and close the connection. The next call reopens it |
| `deleteDatabase()` | Close and delete the whole database |

```ts
import { PersistenceManager } from 'arethesis/core';

const drafts = new PersistenceManager({ dbName: 'drafts' });
drafts.save({ id: '1', type: 'Draft', data: { body: 'Hi' }, version: 1, lastUpdated: Date.now(), sources: new Set(['local']), status: 'fresh' });
await drafts.flush();
console.log(await drafts.count()); // 1
```

### PersistenceOptions

```ts
interface PersistenceOptions {
  dbName?: string;
  maxAge?: number;
  flushDelay?: number;
  openTimeout?: number;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `dbName` | `string` | `'arethesis'` | Database name |
| `maxAge` | `number` | none | Treat saved objects older than this many milliseconds (by `lastUpdated`) as expired |
| `flushDelay` | `number` | `50` | Milliseconds to wait before writing queued changes |
| `openTimeout` | `number` | `5000` | Milliseconds to wait for the database to open before turning persistence off |
