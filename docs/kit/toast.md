# Toast

`<a-toast>` shows short notifications in a corner of the screen. You rarely write the element yourself: call `toast()`, and it uses the page's `<a-toast>`, adding one if there's none. `connectToasts()` shows a toast whenever an optimistic change is rolled back, and optionally when a request fails.

```ts
import { toast, connectToasts } from 'arethesis/components/toast';
```

## Showing a toast

```ts
toast('Saved', 'success');
toast('Couldn’t reach the server', 'error');
toast('Exported 120 rows', { timeout: 10000 });

const handle = toast('Card deleted', { action: { label: 'Undo', run: restore } });
// later, if it no longer applies:
handle.dismiss();
```

The second argument is a kind (`'info'`, `'success'` or `'error'`) or an options object. Each toast has a dismiss button. One with an `action` also has a button that runs the action and dismisses the toast.

## How long a toast stays

- A toast goes after `timeout` ms: 5 seconds by default, 8 seconds for errors. `timeout: 0` keeps it until it's dismissed.
- A toast with an `action` stays until it's used or dismissed, whatever the `timeout`, so there's time to reach it (WCAG 2.2.1).
- While the pointer is over a toast or it has focus, its timer stops, and starts again from the beginning when the pointer or focus leaves.

## Choosing the corner

Place your own `<a-toast>` to choose where toasts appear. `toast()` uses the first `<a-toast>` in the page.

```html
<a-toast position="top-end"></a-toast>
```

`position` is `bottom-end` (the default), `top-end`, `bottom-start` or `top-start`. The theme places `start` on the left and `end` on the right, in any writing direction.

## Rolled-back changes and failed requests

```ts
import { getArethesis } from 'arethesis';
import { connectToasts } from 'arethesis/components/toast';

const app = getArethesis();
const disconnect = connectToasts(app);
```

With no options, every optimistic change the server refuses shows an error toast such as "Couldn’t save that. It’s been undone." (or "add" and "delete" for creates and deletes). Failed requests show nothing, since most failed writes also roll back a change.

Pass functions to write your own messages, or `false` to leave one out. A function can also return `false` to skip one event.

```ts
connectToasts(app, {
  rollback: e => (e.type === 'Draft' ? false : `Couldn’t update ${e.type.toLowerCase()} ${e.objectId}.`),
  httpError: error => `Request failed (${error.status || error.kind})`,
});
```

`rollback` gets the `OptimisticEvent` (`{ id, kind, type, objectId, error }`, where `kind` is `'update'`, `'create'` or `'delete'`). `httpError` gets the `HttpError`; cancelled requests are never reported. See [HTTP](../http.md) and [Data](../data.md). If you'd rather handle failed requests yourself, use `app.http.onError(listener)`.

## Accessibility

- The element has two live regions: info and success toasts go in a `role="status"` region (`aria-live="polite"`), errors in a `role="alert"` region (`aria-live="assertive"`). Both are in the page from the start, so the first message is announced too.
- The element is labelled "Notifications" unless you give it an `aria-label`.
- Where popovers are supported, the element opens in the top layer (`popover="manual"`), above sticky headers and other popups.
- While a modal dialog is open, the rest of the page is inert and its live regions may be silent, so the message is also announced through the framework's shared announcer.
- If a toast has focus when it's dismissed, focus leaves it instead of being lost with it.
- The dismiss button is labelled "Dismiss". Toasts have no keyboard shortcut of their own; reach their buttons with Tab.

## Styling

Each toast is a `.ar-toast` with `data-kind="info|success|error"`, holding `.ar-toast__message`, an optional `.ar-toast__action` and `.ar-toast__close`. The regions are `.ar-toast__region`. Errors use `--ar-danger` and `--ar-danger-text`; success toasts have a `--ar-success` edge; others use `--ar-accent`.

## API reference

### toast()

```ts
function toast(message: string, options?: ToastOptions | ToastKind): ToastHandle
```

Show a toast in the page's first `<a-toast>`, adding one to `<body>` if there's none. Defines `<a-toast>` if needed. Exported from `arethesis/components/toast` and `arethesis/components`.

| Param | Type | Description |
| --- | --- | --- |
| `message` | `string` | The text, shown as plain text |
| `options` | `ToastOptions \| ToastKind` | Options, or just the kind. Default `{}` (an info toast) |

### ToastOptions

```ts
interface ToastOptions {
  kind?: ToastKind;
  action?: { label: string; run: () => void };
  timeout?: number;
}
```

Exported as a type from `arethesis/components/toast` and `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `kind` | `ToastKind` | `'info'` | `'error'` is announced at once, the others politely |
| `action` | `{ label: string; run: () => void }` | | A button with the `label`; pressing it dismisses the toast and calls `run`. The toast then stays until it's dismissed |
| `timeout` | `number` | `5000` (`8000` for errors) | How long it stays, in ms. `0` keeps it until it's dismissed. Ignored with an `action` |

### ToastKind

```ts
type ToastKind = 'info' | 'success' | 'error';
```

### ToastHandle

```ts
interface ToastHandle {
  element: HTMLElement;
  dismiss(): void;
}
```

What `toast()` and `Toaster.show()` return.

| Member | Type | Description |
| --- | --- | --- |
| `element` | `HTMLElement` | The toast's element |
| `dismiss()` | `() => void` | Remove the toast now |

### connectToasts()

```ts
function connectToasts(
  app: { optimistic: OptimisticUpdateManager; http: HttpClient },
  options?: ConnectToastsOptions,
): () => void
```

Show error toasts for rolled-back optimistic changes and, if you ask, failed requests. Pass the Arethesis instance as `app`. Returns a function that disconnects. Exported from `arethesis/components/toast` and `arethesis/components`.

### ConnectToastsOptions

```ts
interface ConnectToastsOptions {
  rollback?: ((event: OptimisticEvent) => string | false) | false;
  httpError?: ((error: HttpError) => string | false) | false;
}
```

Exported as a type from `arethesis/components/toast` and `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `rollback` | `((event: OptimisticEvent) => string \| false) \| false` | a built-in message | The message for a rolled-back change, or `false` for no toasts |
| `httpError` | `((error: HttpError) => string \| false) \| false` | `false` | The message for a failed request. Off unless you give a function |

### Toaster

```ts
class Toaster extends Component
```

The `<a-toast>` element. Exported from `arethesis/components/toast` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `position` | `bottom-end` | `bottom-end`, `top-end`, `bottom-start` or `top-start` (styled by the theme) |
| `aria-label` | `Notifications` | The region's accessible name |

#### Methods

| Member | Type | Description |
| --- | --- | --- |
| `show(message, options?)` | `(message: string, options?: ToastOptions) => ToastHandle` | Show a toast in this element |
| `clear()` | `() => void` | Remove every toast |
