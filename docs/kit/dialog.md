# Dialog

`<a-dialog>` wraps a native `<dialog>` with a heading and a close button. Its `open()` returns a promise of the value it closes with, so asking a question is one `await`. For yes-or-no questions, `confirm()` builds the dialog for you.

```ts
import 'arethesis/components/dialog';
// or, with confirm():
import { confirm } from 'arethesis/components/dialog';
```

## A dialog with a form

Put the content in the element. A `<form method="dialog">` closes the dialog with the pressed button's `value`.

```html
<a-dialog id="rename" heading="Rename card">
  <form method="dialog">
    <label>Title <input name="title" autofocus></label>
    <button value="cancel" formnovalidate>Cancel</button>
    <button value="save">Save</button>
  </form>
</a-dialog>
```

```ts
import type { Dialog } from 'arethesis/components/dialog';

const dialog = document.querySelector<Dialog>('#rename')!;
const result = await dialog.open(); // 'save', 'cancel', or '' if dismissed
if (result === 'save') {
  const title = dialog.querySelector('input')!.value;
  rename(title);
}
```

When the element connects, it moves its children into a `<dialog class="ar-dialog">` with a header (an `h2` from `heading` and a close button) and a body. The heading names the dialog through `aria-labelledby`.

The promise resolves with:

- the `value` of the button that submitted a `<form method="dialog">`;
- the value passed to `close(value)`;
- `''` when the dialog is dismissed with the close button, Escape or the backdrop.

Calling `open()` while the dialog is already open returns another promise for the same result.

## Modal or not

Dialogs are modal by default: they open with `showModal()`, the page behind is inert, focus moves into the dialog, and focus goes back where it was when it closes. Focus goes to the first `[autofocus]` element in the content, or else its first focusable control.

`modal="false"` opens it with `show()` instead: no backdrop, and the page stays usable.

## What closes it

Besides its own buttons and forms, `closedby` decides what else closes the dialog:

| `closedby` | Closes on |
| --- | --- |
| `any` (default) | The close button, Escape, or a click on the backdrop |
| `closerequest` | The close button or Escape |
| `none` | Only your buttons and forms. The close button is hidden |

A click only counts as a backdrop click if it starts and ends on the backdrop, so selecting text and releasing the mouse outside doesn't close the dialog.

## Asking for confirmation

`confirm()` builds an `alertdialog`, opens it, and resolves to `true` if the confirm button was pressed. The dialog is removed afterwards.

```ts
import { confirm } from 'arethesis/components/dialog';

if (await confirm({
  title: 'Delete this card?',
  body: 'It can’t be undone.',
  confirmLabel: 'Delete',
  danger: true,
})) {
  remove();
}
```

With `danger`, the confirm button is styled as dangerous and Cancel has focus, so a stray Enter is safe. Without it, the confirm button has focus.

To have people agree to something first, pass `acknowledge`. It's shown as a checkbox, and the confirm button is disabled until it's ticked:

```ts
await confirm({
  title: 'Use “hypatia” as your handle?',
  acknowledge: 'I understand my handle and posts are public',
});
```

The checkbox then has focus, with or without `danger`.

It fits anywhere a promise of a yes or no is expected, such as `<a-kanban>`'s `beforeDelete` option (see [the kanban board](kanban.md)):

```ts
board.configure({
  // …
  beforeDelete: task => confirm({ title: `Delete “${task.title}”?`, confirmLabel: 'Delete', danger: true }),
});
```

## Styling

The dialog's parts have classes you can style: `.ar-dialog`, `.ar-dialog__header`, `.ar-dialog__heading`, `.ar-dialog__close` and `.ar-dialog__body`. `confirm()` uses `.ar-dialog__actions` for its buttons, `.ar-dialog__acknowledge` for its checkbox, and `.ar-dialog__button`, `.ar-dialog__button--secondary` and `.ar-dialog__button--danger` for the buttons themselves; you can use the same classes in your own dialogs. While it's open, the element has an `open` attribute.

## Keyboard and accessibility

| Key | Action |
| --- | --- |
| Tab / Shift+Tab | Move between the dialog's controls; in a modal dialog, focus stays inside |
| Escape | Close, unless `closedby="none"` |

- The `<dialog>` has `aria-labelledby` pointing at its heading. `confirm()` dialogs have `role="alertdialog"`.
- The close button is labelled "Close".
- In browsers without `showModal()`, the dialog still opens (with the `open` attribute), and Escape and the backdrop still work.

## API reference

### Dialog

```ts
class Dialog extends Component
```

The `<a-dialog>` element. Exported from `arethesis/components/dialog` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `heading` | `''` | The dialog's heading and accessible name. Can change at any time |
| `modal` | modal | `false` opens it without a backdrop and without making the page inert. Can change at any time |
| `closedby` | `any` | `any`, `closerequest` or `none`: what closes it besides its buttons. Can change at any time |
| `open` | | Set by the element while it's open. Read-only: use `open()` |

`modal` and `closedby` can change at any time. The close button shows or hides at once; the rest applies from the next time the dialog opens.

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `open()` | `() => Promise<string>` | Open it. Resolves with the value it closes with |
| `close(returnValue?)` | `(returnValue?: string) => void` | Close it. `returnValue` (default `''`) resolves `open()`'s promise |
| `isOpen` | `boolean` (read-only) | Whether it's open |
| `returnValue` | `string` (read-only) | The value it last closed with |
| `dialog` | `HTMLDialogElement` (read-only) | The inner `<dialog>`, built on first access if needed |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `dialog:open` | `{}` | It opened |
| `dialog:close` | `{ returnValue: string }` | It closed, by any means |

### DialogEvents

```ts
interface DialogEvents {
  'dialog:open': Record<string, never>;
  'dialog:close': { returnValue: string };
}
```

The element's events, by name, with their `detail`. Exported as a type from `arethesis/components/dialog` and `arethesis/components`.

### confirm()

```ts
function confirm(options: ConfirmOptions): Promise<boolean>
```

Ask a yes-or-no question in a modal dialog. Resolves to `true` if confirmed, `false` if cancelled or dismissed. Defines `<a-dialog>` if needed. Exported from `arethesis/components/dialog` and `arethesis/components`.

### ConfirmOptions

```ts
interface ConfirmOptions {
  title: string;
  body?: string | Node;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  acknowledge?: string;
}
```

Exported as a type from `arethesis/components/dialog` and `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | | The question, shown as the heading |
| `body` | `string \| Node` | | Text (in a `<p>`) or nodes under the heading |
| `confirmLabel` | `string` | `'OK'` | The confirm button's text |
| `cancelLabel` | `string` | `'Cancel'` | The cancel button's text |
| `danger` | `boolean` | `false` | A destructive action: the confirm button is styled as dangerous, and Cancel gets focus |
| `acknowledge` | `string` | | The label of a checkbox that has to be ticked before the confirm button is enabled |
