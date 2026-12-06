# Components

Components extend `Component` and are registered with `defineComponent`. They render into the Light DOM, so global CSS, `querySelector` and dev tools work as usual. A component renders a template into itself and binds to data in the store: one object, or a list of them. When the data changes, only the affected DOM is patched.

```ts
import { Component, defineComponent } from 'arethesis';

@defineComponent({ tag: 'task-item', template: '/templates/task-item.html' })
export class TaskItem extends Component {
  static bindConfig = { fields: { title: {}, due: { displayType: 'date' }, done: { displayType: 'boolean' } } };

  protected onConnected() {
    this.delegate('click', '[data-action=toggle]', () => this.toggle());
  }

  protected onBind(obj) {
    this.classList.toggle('is-done', obj.data.done);
  }
}
```

Everything on this page is exported from both `arethesis` and `arethesis/core`. Components need a running app: call `getArethesis()` before the first one connects. How fields are rendered is covered in [Binding and validation](binding.md).

## Registering a component

`defineComponent` registers the class as a custom element and tells it where its templates are. Use it as a decorator (legacy `experimentalDecorators` or standard decorators both work) or as a plain function:

```ts
@defineComponent({ tag: 'person-card', template: '/templates/person-card.html' })
class PersonCard extends Component {}

// Without decorators:
class PersonBadge extends Component {}
defineComponent({ tag: 'person-badge', html: '<template id="main"><span data-bind="name"></span></template>' })(PersonBadge);
```

- **`tag`** must be a valid custom element name: lowercase, starting with a letter, with a hyphen. Anything else throws.
- **`html`** is inline markup in the same format as a template file. It takes precedence over `template`.
- **`template`** is the URL of an HTML file. It's fetched once, the first time a component needs it, and shared by every instance.
- **Neither:** the component has no template. It keeps whatever children it already has and binds to them.
- **Already defined:** if the tag is already registered, `defineComponent` skips `customElements.define`, so loading a module twice is harmless.

## Templates

A template source (an inline `html` string or a file) holds `<template id>` elements:

```html
<template id="main">
  <h2 data-bind="name"></h2>
  <p data-bind="email"></p>
</template>
<template id="loading"><div class="skeleton"></div></template>
<template id="error">
  <p data-error-message></p>
  <button data-retry>Try again</button>
</template>
```

| id | Used for |
| --- | --- |
| `main` | The component's content. Required, unless the file has no `<template>` elements at all, in which case the whole file is the main template. Use another id with `defineComponent({ …, templateId: 'login' })`, for example to share one template file between components. |
| `loading` | Shown while a missing object is fetched, or during `fetchData()`. Optional. Change the id with `loadingTemplateId`. |
| `error` | Shown when loading fails. Put the message in `[data-error-message]` and add a `[data-retry]` button. Optional. Change the id with `errorTemplateId`. |
| `item` | Each list item. Override with `bindConfig.itemTemplate`. |
| any | Lists can name their own placeholders with `bindConfig.emptyTemplate`, `loadingTemplate` and `errorTemplate`, for example `'empty'`. |

The `loading` and `error` templates are only used if the file defines them. Without one, the component keeps its current content and only `data-state` changes.

## Binding to one object

```ts
card.bind({ type: 'Person', id: 42 });
card.bind({ type: 'Person', id: 42 }, { fields: { name: {} } }); // explicit config
card.unbind();
```

- **Config:** the fields come from the second argument, or from `static bindConfig` on the class.
- **Fetching:** if the object isn't in the store and its type has an `endpoint`, it's fetched. The `loading` template shows meanwhile. A stale object is shown at once and refetched.
- **Updates:** when the object changes in the store, only the changed fields are patched, then `onBind(obj)` runs.
- **Invalidation:** when the object is invalidated (for example by SSE), the component gets `data-stale` and refetches. The content stays visible, with `data-updating` set until the new data arrives.
- **Errors:** if the first fetch fails, the `error` template is shown. If a refetch fails, the old content stays and the object's status becomes `'error'`.
- **Deletion:** if the object is deleted from the store, the state goes back to `idle` and `onUnbind()` runs. The content is left as it is.
- **Two-way fields:** edits to `twoWay` fields are written back to the store and the component emits `data-change`, unless your config has its own `onChange`.

## Binding to a list

```ts
const view = list.bindList({ type: 'Task', endpoint: 'listTasks', pageSize: 20 }, {
  fields: { title: {}, assignee: {} },
  itemTemplate: 'item',
  emptyTemplate: 'empty',
  loadingTemplate: 'loading',
  errorTemplate: 'error',
  infiniteScroll: { threshold: 300 },
});
```

`bindList(config)` gets or creates the ListView for the config (see [Data](data.md)) and binds to it. You can also pass a ListView you already have to `bind(view)`. An idle or stale view is loaded.

- **Where items go:** into `[data-items]`, or the element matching `bindConfig.itemsSelector`, or else the component itself.
- **Keyed by id:** each item element gets `data-id`. Existing elements are reused and moved, never re-created, so focus and scroll position survive updates. When an object changes, only its element is patched, then `onItemRender(el, obj)` runs.
- **Item template:** each item is the first element of the item template, cloned. Keep one root element per item, for example one `<li>` or one `<tr>`.
- **Optimistic items:** an item whose latest change is an unconfirmed optimistic edit gets `data-pending`.
- **Placeholders:** while the list has no items, the loading, error or empty template (whichever applies and is configured) is added to the container. Its elements get `data-placeholder="<id>"` and are removed when items arrive. The error placeholder supports `[data-error-message]` and `[data-retry]` like the error template.
- **Infinite scroll:** with `infiniteScroll`, an invisible sentinel (`.ar-scroll-sentinel`) is added after the items, and the next page loads when it comes within `threshold` px (default 300) of the visible area. Set `root: 'self'` when the component itself scrolls.
- **Busy state:** the container gets `aria-busy="true"` while a page loads.

```html
<template id="main">
  <ul data-items></ul>
</template>
<template id="item">
  <li><span data-bind="title"></span> <small data-bind="assignee"></small></li>
</template>
<template id="empty"><li class="muted">Nothing to do.</li></template>
<template id="loading"><li class="skeleton"></li></template>
```

### Long lists

Set `virtualize` to keep long lists light:

- **`'window'` (or `true`):** only the items on screen are in the DOM, plus `overscan` (default 8) on each side, with spacers (`.ar-virtual-spacer`) standing in for the rest. Items scroll in and out as you scroll. The item that has focus stays rendered, and so does any item you pin with `this.pinItem(id)` (it returns a function that unpins). Items must be one height. It's measured from the first item, or set with `itemSize`. Tell it what scrolls with `scroller`: a selector inside the component, `'self'`, or `'viewport'` (the default).
- **`'css'`:** every item stays in the DOM, but the browser skips rendering the ones off screen (`content-visibility: auto`). Find-in-page and screen readers' browse mode still see every item, so prefer it unless the list is very long. It has no effect on table rows. The container gets the `ar-virtual-css` class, which the kit theme styles; `itemSize` sets `--ar-item-size` as the placeholder height. Without the theme CSS, add the rule yourself.

```ts
list.bindList({ type: 'Task', endpoint: 'listTasks' }, { fields: { title: {} }, virtualize: { mode: 'window', itemSize: 48 } });
```

```css
.ar-virtual-css > * { content-visibility: auto; contain-intrinsic-size: auto var(--ar-item-size, 3rem); }
```

Override `onItemPosition(el, index, view)` to annotate items with their position, for example `aria-rowindex`; it's called for every rendered item. `revealItem(index)` scrolls a virtualized list to an item and returns its element, and `onItemRemove(el)` runs before an item's element is removed.

### Rebinding and moving

- **One binding at a time:** a component has one binding. Calling `bind()` or `bindList()` again replaces it. The previous list's rows, placeholder and infinite-scroll sentinel are removed, and the new list renders in their place.
- **`unbind()`:** stops listening and removes the list's rows. An object binding's content is left as it is.
- **Moving a component:** a component moved in the DOM (disconnected, then connected again) keeps its binding, and its rows stay live. It's only unbound if you call `unbind()`.

## Islands

On a server-rendered page, components bind themselves from attributes when they connect:

```html
<person-card data-source="Person:42"></person-card>
<task-list data-list="listTasks" data-filters='{"done":false}' data-page-size="20"></task-list>
<task-list data-list="searchTasks" data-type="Task"></task-list>
```

- **`data-source="Type:id"`** binds to one object, as `bind({ type, id })`.
- **`data-list="endpointName"`** binds to a list, as `bindList({ type, endpoint, filters, pageSize })`. The type comes from the endpoint's `type`, or from `data-type`.
- **`data-filters`** is JSON. Invalid JSON is logged and ignored.
- **`data-page-size`** is a number.

Attributes are only read when the component isn't bound yet. Every island shares the one store, so two islands showing `Person:42` stay in step.

### Hydration

Add `data-hydrate` to keep server-rendered children instead of rendering the main template. The binding then patches those children in place:

```html
<person-card data-source="Person:42" data-hydrate>
  <h2 data-bind="name">Alice Hopper</h2>
</person-card>
```

The text is kept until the object's data arrives, then kept up to date. A component defined without `html` or `template` always hydrates.

If the object has to be fetched first, the server markup stays in place while it loads: the `loading` template isn't rendered over it (and neither is it during `fetchData()`), though `data-state` is still `loading`. If the fetch fails, the `error` template is shown as usual.

Components wait for their children to be parsed before rendering, so islands work in markup that's still loading and in HTML inserted with `innerHTML`.

## State and styling hooks

The component reflects what it's doing in attributes you can style:

| Attribute | Where | Meaning |
| --- | --- | --- |
| `data-state` | component | `idle`, `loading`, `loaded`, `empty` (a list with no items) or `error` |
| `aria-busy` | component | Present while `data-state` is `loading` |
| `data-updating` | component | A bound object is being refetched; the old content is still shown |
| `data-stale` | component | A bound object was invalidated and hasn't been refreshed yet |
| `aria-busy` | items container | `"true"` while a list page loads |
| `data-id` | each item | The item's object id |
| `data-pending` | each item | The item's latest change is an unconfirmed optimistic edit |
| `data-placeholder` | placeholder elements | The id of the loading, empty or error template they came from |

```css
task-list[data-state='loading'] { opacity: 0.6; }
person-card[data-updating] h2::after { content: ' …'; }
[data-pending] { font-style: italic; }
```

## Events

```ts
const off = card.on<DataChangeDetail>('data-change', ({ field, value }) => {});
this.emit('task-toggled', { id }); // bubbling, cancelable CustomEvent
```

`on<T>()` and `emit<T>()` take the detail type as a type argument; without one it's a `DataValue`. `on()` passes the event's `detail` first and the event second, and returns a function that removes the listener. `emit()` dispatches a CustomEvent that bubbles, is composed and is cancelable, and returns `false` if a listener called `preventDefault()`.

Choose event names the DOM doesn't use (`row-select`, not `select`), because native events bubble through components too.

The base class emits one event itself:

| Event | Detail | When |
| --- | --- | --- |
| `data-change` | `DataChangeDetail`: `{ type, id, field, value }` | A `twoWay` field of a bound object or list item was edited and written back to the store. `field` is the data path. Not emitted when your bind config has its own `onChange`. |

## Loading your own data

`fetchData(fn)` runs any async function with the loading and error templates. On success the main template comes back and the current binding is re-applied:

```ts
@defineComponent({ tag: 'usage-panel', template: '/templates/usage-panel.html' })
class UsagePanel extends Component {
  protected async onConnected() {
    const usage = await this.fetchData(() => app.fetch('getUsage'));
    if (usage) this.querySelector('[data-total]')!.textContent = String(usage.total);
  }

  protected onRetry() {
    void this.onConnected();
  }
}
```

It returns the result, or `null` if `fn` threw. On failure the error is in `this.error`, `data-state` is `error`, and the `error` template shows a message from `formatErrorMessage()`.

## Error messages

`formatErrorMessage(error)` turns an error into the text put in `[data-error-message]`. Override it to change the wording. The defaults:

| Error | Message |
| --- | --- |
| `HttpError` with status 0 | You appear to be offline. Check your connection and try again. |
| 401 | Please sign in to continue. |
| 403 | You don’t have permission to view this. |
| 404 | This item could not be found. |
| 408 | The server took too long to respond. |
| 429 | Too many requests. Please wait a moment. |
| 500 and above | Something went wrong on our side. Please try again. |
| Other `HttpError` | The error's `displayMessage` |
| Any other error | Its `message`, or "Something went wrong." |

```ts
protected formatErrorMessage(error: Error) {
  return error instanceof HttpError && error.status === 404 ? 'This task was deleted.' : super.formatErrorMessage(error);
}
```

The `[data-retry]` button calls `retry()`: it refetches the bound source, then calls `onRetry()`.

## Helpers

| Method | Purpose |
| --- | --- |
| `this.listen(target, type, handler, options?)` | `addEventListener` that's removed on disconnect |
| `this.delegate(type, selector, (event, el, itemId) => …)` | Delegated events within the component |
| `this.signal` | An `AbortSignal` that aborts on disconnect, for your own listeners and `shortcuts()` |
| `this.useMixin(name, options, element?)` | Apply a mixin; destroyed on disconnect |
| `this.fetchData(fn)` | Run with the loading/error templates; the binding is restored afterwards |
| `this.render(templateId)` | Swap in a template (race-safe) |
| `this.refetch()` / `this.retry()` | Reload the bound source |
| `this.ready` | Resolves after the first render |

Component internals use true `#private` fields, so your subclass can use any property names (`items`, `bound`, …) without clashing.

## Lifecycle

1. **Connected (first time):** the component waits for its children to be parsed, renders the main template (or keeps its children with `data-hydrate`), and resolves `ready`.
2. **`onConnected()`** runs, every time the element is connected.
3. **Binding:** a binding kept from a move is restored; otherwise `data-source` or `data-list` is read.
4. **Data:** `onBind(obj)` runs after each render of a bound object; for lists, `onItemRender`, `onItemPosition` and `onListChange` run as items render.
5. **Disconnected:** listeners from `listen()`, `delegate()` and `signal` are removed, mixins are destroyed, the binding is suspended, and `onDisconnected()` runs.

If you override `connectedCallback` or `disconnectedCallback`, call `super`. Prefer the hooks.

## Form controls

A component that is a form control extends `FormAssociatedComponent`. It then works in a native `<form>` like an `<input>`: its value is submitted under its `name`, `required` and `setCustomValidity()` feed `validity`, and a form reset, a disabled `<fieldset>` and back/forward restore all work. `DataBinder` and `<a-form>` treat it as a control.

```ts
import { FormAssociatedComponent, defineComponent } from 'arethesis';

@defineComponent({ tag: 'star-rating', html: '<template id="main"><div role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="5"></div></template>' })
class StarRating extends FormAssociatedComponent<number> {
  protected get focusTarget() { return this.querySelector<HTMLElement>('[role=slider]')!; }
  protected serialize(value: number) { return value ? String(value) : null; }
  protected parse(state: string) { return Number(state); }
  protected emptyValue() { return 0; }
  protected override onValueChange(value: number) { this.focusTarget.setAttribute('aria-valuenow', String(value)); }

  protected override onConnected() {
    this.delegate('keydown', '[role=slider]', e => {
      const key = (e as KeyboardEvent).key;
      if (key === 'ArrowRight') this.commitValue(Math.min(5, this.value + 1));
      if (key === 'ArrowLeft') this.commitValue(Math.max(0, this.value - 1));
    });
    this.delegate('focusout', '[role=slider]', () => this.markTouched());
  }
}
```

```html
<form>
  <label for="rating">Rating</label>
  <star-rating id="rating" name="rating" required></star-rating>
  <button>Send</button>
</form>
```

- **Your part:** implement `focusTarget`, `serialize`, `parse` and `emptyValue`. Call `commitValue(next)` when the user changes the value; it updates the form value and validity, calls `onValueChange`, and fires `input` and `change`.
- **Several entries:** to submit more than one value under the name (a multi-select), return `FormData` from `serialize` and override `parseFormData(state)` to read every entry back on back/forward restore, for example `state.getAll(this.name)`.
- **Setting `value` from code** doesn't fire events. The first value set is the one a form reset goes back to.
- **Validation:** `required` with an empty value gives "Please fill in this field.". Override `isEmpty(value)` to change what counts as empty, and `validate(value)` to add your own check (return a message, or `''`). `setCustomValidity(message)` works as on an input.
- **`aria-invalid`** is set on `focusTarget` only after you call `markTouched()`, usually on blur, so a pristine field doesn't show as invalid.
- **Disabled:** when a surrounding `<fieldset>` is disabled, the component gets `data-form-disabled` and `onDisabledChange(disabled)` runs. Use it to update `tabindex` and `aria-disabled`.
- **Labels:** components live in the Light DOM, so the inner control must not have a `name` of its own. A `<label for>` pointing at the component names its `focusTarget` through `aria-labelledby`, and clicking the label focuses it.
- **Old browsers:** where `attachInternals` isn't supported, `internals` is `null`. The component still works, but doesn't take part in native form submission.

## Templates without components

The shared `templateLoader` is what components use. Use it directly to warm the cache, swap the fetch in tests, or register templates by key:

```ts
import { templateLoader } from 'arethesis';

await templateLoader.preload(['/templates/task-item.html', '/templates/person-card.html']);

templateLoader.register('snippets', '<template id="hint"><p class="hint"></p></template>');
const fragment = await templateLoader.load('snippets', 'hint'); // a fresh clone every call
```

Files are fetched once, and concurrent loads share one request. A failed fetch isn't cached, so the next load tries again.

## API reference

### Component

```ts
abstract class Component extends HTMLElement
```

The base class for every component. Exported from `arethesis` and `arethesis/core`.

#### Static properties

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `bindConfig` | `BindConfig` | `undefined` | Bind config used when `bind()` is called without one, and for islands. See [BindConfig](binding.md). |

#### Public properties and methods

```ts
readonly ready: Promise<void>;
get source(): BindSource | null;
bind(source: BindSource, config?: BindConfig): void;
bindList(config: ListViewConfig, bindConfig?: BindConfig): ListView;
unbind(): void;
refetch(): Promise<void>;
retry(): Promise<void>;
on<T = DataValue>(event: string, handler: (detail: T, event: CustomEvent<T>) => void): () => void;
emit<T = DataValue>(event: string, detail?: T): boolean;
connectedCallback(): Promise<void>;
disconnectedCallback(): void;
```

| Member | Description |
| --- | --- |
| `ready` | Resolves once the template has rendered for the first time (or right after children are parsed, when hydrating). |
| `source` | What the component is bound to: an `ObjectRef` (`{ type, id }`, with `id` as a string) or a `ListView`. `null` when unbound. |
| `bind(source, config?)` | Bind to one object or a ListView. Replaces any previous binding. `config` overrides `static bindConfig`. |
| `bindList(config, bindConfig?)` | Get or create the ListView for `config`, bind to it, and return it. |
| `unbind()` | Stop listening and remove list rows. Sets `data-state` to `idle` and calls `onUnbind()` if something was bound. |
| `refetch()` | Refetch the bound object through its type's endpoint, or refresh the bound list. Does nothing when unbound or when the type has no endpoint. |
| `retry()` | `refetch()`, then `onRetry()`. Called by `[data-retry]` buttons. |
| `on(event, handler)` | Listen for a CustomEvent on this element; returns an unsubscribe function. |
| `emit(event, detail?)` | Dispatch a bubbling, composed, cancelable CustomEvent. Returns `false` if it was canceled. |
| `connectedCallback()` | Custom element callback. Call `super.connectedCallback()` if you override it. |
| `disconnectedCallback()` | Custom element callback. Call `super.disconnectedCallback()` if you override it. |

#### Protected properties

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `state` | `ComponentState` | `'idle'` | The current state, mirrored to `data-state`. Read-only in practice; the component sets it. |
| `error` | `Error \| null` | `null` | The last error shown by `showError()`. Cleared when `fetchData()` starts. |
| `mainTemplateId` | `string` | `defineComponent`'s `templateId`, else `'main'` | Template for the main state. |
| `loadingTemplateId` | `string` | `'loading'` | Template for the loading state. |
| `errorTemplateId` | `string` | `'error'` | Template for the error state. |
| `signal` | `AbortSignal` | | Aborts on disconnect. A fresh one is made on each connect. |
| `metadata` | `ComponentMetadata \| undefined` | | The `defineComponent` options for this class. |
| `bindConfig` | `BindConfig \| undefined` | | The config in effect: the one passed to `bind()`, else `static bindConfig`. |

Override a template id as a class field:

```ts
class CompactCard extends Component {
  protected loadingTemplateId = 'skeleton';
}
```

#### Protected methods

```ts
protected listen<K extends keyof HTMLElementEventMap>(target: EventTarget, type: K | string, handler: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions): void;
protected delegate(type: string, selector: string, handler: (event: Event, target: Element, itemId: string | null) => void): void;
protected useMixin<N extends keyof BuiltInMixins>(name: N, options?: BuiltInMixins[N]['options'], element?: HTMLElement): BuiltInMixins[N]['instance'] | null;
protected useMixin<N extends string, O extends object = JsonObject>(name: N extends keyof BuiltInMixins ? never : N, options?: O, element?: HTMLElement): MixinInstance<O> | null;
protected hasTemplate(templateId: string): Promise<boolean>;
protected loadTemplate(templateId: string): Promise<DocumentFragment | null>;
protected render(templateId: string): Promise<boolean>;
protected fetchData<T>(fetcher: DataFetcher<T>): Promise<T | null>;
protected showError(err: unknown): Promise<void>;
protected formatErrorMessage(error: Error): string;
protected pinItem(id: string): () => void;
protected itemIndex(id: string): number;
protected itemElement(id: string): Element | undefined;
protected revealItem(index: number): Promise<Element | null>;
```

| Method | Description |
| --- | --- |
| `listen(target, type, handler, options?)` | `addEventListener` with `signal`, so it's removed on disconnect. |
| `delegate(type, selector, handler)` | One listener on the component; `handler` runs when `type` fires on an element matching `selector` inside it. Gets the event, the matched element and the closest `[data-id]` (the item id), or `null`. |
| `useMixin(name, options?, element?)` | Apply a registered mixin to the component or a child (`element`, default the component). Destroyed on disconnect. Returns `null` if the mixin isn't registered. A built-in name (one in `BuiltInMixins`) types the options and the returned instance, so `this.useMixin('tooltip', { content: 'Hi' })` gives a `TooltipInstance`; other names give a plain `MixinInstance`. See [Mixins](mixins.md). |
| `hasTemplate(id)` | Whether the template source defines `<template id>`. `false` without a template source or if the file fails to load. |
| `loadTemplate(id)` | A fresh clone of a template, or `null` (load errors are logged). |
| `render(id)` | Replace the component's children with a template. Only the latest of overlapping calls writes. Resolves `true` if it rendered. |
| `fetchData(fn)` | Run `fn` with the loading and error templates. Resolves to its result, or `null` if it threw. |
| `showError(err)` | Accepts any thrown value. Sets `error` (wrapping non-`Error` values), sets `data-state="error"` and renders the error template, filling `[data-error-message]` and wiring `[data-retry]`. |
| `formatErrorMessage(error)` | The user-facing text for an error. Override to customize. |
| `pinItem(id)` | Keep an item rendered while it's off screen in a virtualized list. Returns a function that unpins it. Pins are counted, so pin and unpin in pairs. |
| `itemIndex(id)` | The item's index in the bound list, or `-1`. |
| `itemElement(id)` | The rendered element for an item, if it's in the DOM. |
| `revealItem(index)` | Scroll a virtualized list so the item at `index` renders, and return its element. In other lists it just returns the element. `null` when not bound to a list or out of range. |

#### Lifecycle hooks

Override these; the base versions do nothing.

| Hook | When |
| --- | --- |
| `onConnected()` | After the first render, each time the element is connected |
| `onDisconnected()` | After removal from the DOM |
| `onBind(obj: StoredObject)` | After bound object data is rendered, initially and on every change |
| `onUnbind()` | After `unbind()`, or when the bound object is deleted |
| `onItemRender(el: Element, obj: StoredObject)` | After a list item is created or updated |
| `onItemPosition(el: Element, index: number, view: ListView)` | For every rendered item each time the list renders |
| `onItemRemove(el: Element)` | Before an item's element is removed (deleted, or scrolled out of a virtualized list) |
| `onListChange(view: ListView)` | After a bound ListView renders |
| `onRetry()` | After `retry()`, for example from a `[data-retry]` button |

#### Attributes read

| Attribute | Description |
| --- | --- |
| `data-source` | `Type:id` of an object to bind to |
| `data-list` | Name of a list endpoint to bind to |
| `data-type` | Item type for `data-list`, when the endpoint doesn't declare one |
| `data-filters` | JSON filters for `data-list` |
| `data-page-size` | Page size for `data-list` |
| `data-hydrate` | Keep the server-rendered children instead of rendering the main template |

Inside templates, the component looks for `[data-items]` (list container), `[data-error-message]` and `[data-retry]`.

### defineComponent

```ts
function defineComponent(options: DefineComponentOptions): <T extends CustomElementConstructor>(constructor: T, context?: Pick<ClassDecoratorContext, 'kind'>) => T;
```

Registers a custom element and its template. Exported from `arethesis` and `arethesis/core`. Throws if `tag` isn't a valid custom element name.

### DefineComponentOptions

```ts
interface DefineComponentOptions {
  tag: string;
  template?: string;
  html?: string;
  templateId?: string;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `tag` | `string` | required | Custom element name: lowercase letters, with a hyphen. |
| `template` | `string` | | URL of an HTML file with one or more `<template id>` elements. |
| `html` | `string` | | Inline HTML in the same format. Takes precedence over `template`. |
| `templateId` | `string` | `'main'` | The template id for the main state. |

### getComponentMetadata

```ts
function getComponentMetadata(constructor: object): ComponentMetadata | undefined;
```

Returns the metadata `defineComponent` stored on a class, or `undefined`. Exported from `arethesis` and `arethesis/core`.

```ts
getComponentMetadata(customElements.get('person-card')!)?.template; // '/templates/person-card.html'
```

### ComponentMetadata

```ts
interface ComponentMetadata extends DefineComponentOptions {
  templateKey?: string;
}
```

`templateKey` is the key the template loader caches the template under: the `template` URL, or `inline:<tag>` for `html`. It's unset when the component has no template.

### COMPONENT_METADATA

```ts
const COMPONENT_METADATA: unique symbol; // Symbol.for('arethesis.componentMetadata')
```

The symbol the metadata is stored under on the class. Prefer `getComponentMetadata`.

### ComponentState

```ts
type ComponentState = 'idle' | 'loading' | 'loaded' | 'empty' | 'error';
```

Mirrored to `data-state`. `empty` is used by list bindings with no items.

### BindSource

```ts
type BindSource = ObjectRef | ListView;
```

What `bind()` accepts: `{ type, id }` or a ListView.

### DataChangeDetail

```ts
interface DataChangeDetail {
  type: string;
  id: string;
  field: string;
  value: DataValue;
}
```

The detail of the `data-change` event: the object's type and id, the field's data path, and the new value. Exported as a type from `arethesis` and `arethesis/core`.

### DataFetcher

```ts
type DataFetcher<T> = () => Promise<T>;
```

The function passed to `fetchData()`.

### FormAssociatedComponent

```ts
abstract class FormAssociatedComponent<V = string> extends Component
```

A component that's a form control, with value type `V`. Exported from `arethesis` and `arethesis/core`.

#### Implement these

```ts
protected abstract get focusTarget(): HTMLElement;
protected abstract serialize(value: V): string | FormData | null;
protected abstract parse(state: string): V;
protected abstract emptyValue(): V;
```

| Member | Description |
| --- | --- |
| `focusTarget` | The inner element that takes focus, gets the label and carries `aria-invalid`. |
| `serialize(value)` | How the value is submitted. `null` submits nothing. Return `FormData` to submit several entries, for example one per selected id. The result is also saved for back/forward restore. |
| `parse(state)` | Turn a string saved by `serialize` back into a value. `FormData` goes to `parseFormData` instead. |
| `emptyValue()` | The value when nothing is chosen. |

#### Public properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `static formAssociated` | `true` | Marks the class as a form control for the browser and for `isFormAssociated()`. |
| `name` | `string` | The name the value is submitted under. Reflects the `name` attribute; `''` when unset. |
| `form` | `HTMLFormElement \| null` | The owning form (read-only). |
| `value` | `V` | The current value, or `emptyValue()`. Setting it doesn't fire events; the first value set is restored on form reset. |
| `disabled` | `boolean` | Reflects the `disabled` attribute. |
| `required` | `boolean` | Reflects the `required` attribute. Setting it revalidates. |
| `validity` | `ValidityState \| undefined` | Read-only. `undefined` without `attachInternals`. |
| `validationMessage` | `string` | The current error, or `''`. |
| `willValidate` | `boolean` | Whether the control takes part in validation. |
| `checkValidity()` | `boolean` | `true` if valid; otherwise fires `invalid` and returns `false`. |
| `reportValidity()` | `boolean` | Like `checkValidity()`, and the browser shows the message. |
| `setCustomValidity(message)` | `void` | Set an error of your own, or clear it with `''`. |
| `focus(options?)` | `void` | Focuses `focusTarget`. |
| `formResetCallback()` | `void` | Browser callback: restores the reset value and clears the touched state. |
| `formDisabledCallback(disabled)` | `void` | Browser callback: toggles `data-form-disabled` and calls `onDisabledChange()`. |
| `formStateRestoreCallback(state: string \| File \| FormData \| null)` | `void` | Browser callback: restores a saved string through `parse()`, or saved `FormData` through `parseFormData()`. |

#### Protected members

| Member | Description |
| --- | --- |
| `internals: ElementInternals \| null` | The element internals, or `null` where `attachInternals` isn't supported. |
| `commitValue(next, { silent? })` | Set the value from user input: updates the form value and validity, calls `onValueChange`, and fires `input` and `change` unless `silent` (default `false`). |
| `onValueChange(value)` | Hook: the value changed. Render it here. |
| `onDisabledChange(disabled)` | Hook: a surrounding fieldset or form was disabled or enabled. `disabled` is `true` if either it or the component is disabled. |
| `parseFormData(state)` | Turn `FormData` saved by `serialize` back into a value, on back/forward restore. The default parses the first string entry with `parse()` (or returns `emptyValue()`); override it when the value has several entries. |
| `isEmpty(value)` | Whether the value counts as empty for `required`. Default: `serialize(value)` is `null` or `''`. |
| `validate(value)` | Your own check; return a message, or `''` if valid. |
| `markTouched()` | Mark the control as interacted with, so `aria-invalid` shows. Call it on blur. |
| `focusTargetOrNull()` | `focusTarget`, or `null` if it throws (before the template renders). |

#### Events

| Event | When |
| --- | --- |
| `input` | `commitValue()` without `silent` |
| `change` | `commitValue()` without `silent`, right after `input` |

Both bubble and are plain `Event`s; read the new value from `event.target.value`.

### TemplateLoader

```ts
class TemplateLoader {
  setFetch(fetchImpl: typeof fetch): void;
  register(key: string, html: string): void;
  load(path: string, templateId?: string): Promise<DocumentFragment>;
  has(path: string, templateId: string): Promise<boolean>;
  preload(paths: string[]): Promise<void>;
  isCached(path: string): boolean;
  clearCache(): void;
}
```

Fetches, parses and caches template files. Exported from `arethesis` and `arethesis/core`. Components use the shared `templateLoader` instance; create your own only for isolated tests.

| Method | Description |
| --- | --- |
| `setFetch(fetchImpl)` | Use a custom `fetch`, for tests or mock backends. Default: the global `fetch`. |
| `register(key, html)` | Store inline HTML under `key`, so `load(key)` never hits the network. Replaces an earlier registration. |
| `load(path, templateId?)` | Without `templateId`, a clone of the whole file. With it, a clone of that `<template>`'s content. Asking for `'main'` in a file with no `<template>` elements returns the whole file. Rejects if the file fails to load (non-2xx) or the template isn't there. |
| `has(path, templateId)` | Loads the file and resolves whether it has `<template id="templateId">`. |
| `preload(paths)` | Fetch files ahead of time. |
| `isCached(path)` | Whether a file or registration is in the cache. |
| `clearCache()` | Drop every cached file, inline registrations included. |

### templateLoader

```ts
const templateLoader: TemplateLoader;
```

The shared loader every component uses. Exported from `arethesis` and `arethesis/core`.
