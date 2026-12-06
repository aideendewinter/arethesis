# Form

`<a-form>` adds validation, an accessible error summary, submission and server-side errors to a regular `<form>`. The form stays plain HTML: it works with native controls, labels and `<a-combobox>`, and you write no JavaScript for the common case.

```ts
import 'arethesis/components/form';
```

## Getting started

Wrap a form and name an endpoint:

```html
<a-form data-endpoint="createAccount" data-type="Account">
  <form>
    <div data-error-summary hidden></div>

    <label for="email">Email</label>
    <input id="email" name="email" type="email" required>

    <label for="user">Username</label>
    <input id="user" name="username" required minlength="3" data-rules='[{"type":"usernameAvailable"}]'>

    <label><input name="terms" type="checkbox" required> I accept the terms</label>

    <button>Create account</button>
  </form>
</a-form>
```

On submit it:

1. Validates every field. If any fail, it fills the error summary and focuses its first link.
2. Sends the values to the endpoint (`POST`, or the endpoint's method) as a JSON body.
3. On success, normalizes the response into the store as `data-type` (or the endpoint's `type`) and emits `submit-success`.
4. On a `422` or `400` response with `{ errors: { field: message } }` (a message, or an array of messages joined with spaces), shows each message on its input, focuses the first invalid one, and emits `submit-error`.

```ts
const form = document.querySelector('a-form');
form.on('submit-success', ({ result }) => location.assign(`/accounts/${result.id}`));
form.on('submit-error', ({ error }) => toast('Could not create the account', 'error'));
```

While it submits, the `<form>` has `aria-busy="true"` and the submit button has `aria-disabled="true"`. A second submit in the meantime is ignored.

## Validation rules

Native attributes become rules, so the markup you'd write anyway is the configuration:

| Attribute | Rule |
| --- | --- |
| `required` | `required` (also sets `aria-required="true"`) |
| `type="email"` | `email` |
| `type="url"` | `url` |
| `type="tel"` | `phone` |
| `minlength` | `minLength` (inputs and textareas) |
| `maxlength` | `maxLength` |
| `min`, `max` | `min`, `max` (not on date inputs) |
| `pattern` | `pattern`, matched against the whole value |

`data-rules` adds any other rule as JSON, including your own and async ones:

```ts
app.validation.registerValidator('usernameAvailable', async (value, params, { signal }) => {
  const res = await fetch(`/api/usernames/${encodeURIComponent(String(value))}`, { signal });
  return res.status === 404 || 'That username is taken';
});
```

```html
<input name="nickname" data-rules='[{"type":"minLength","params":{"min":2},"message":"At least {min} letters, please"}]'>
```

Fields are validated when they lose focus or change, and again as you type (debounced) once they've been visited or shown an error. The browser's own validation is turned off (`novalidate`), so messages look the same everywhere. The field's label (without a trailing `*`) is the `{label}` in messages. See [binding](../binding.md) for the built-in validators, messages and how errors are shown.

### The error summary

When a submit fails validation, the summary lists every error as a link to its field, and the first link takes focus. It goes in the element with `data-error-summary`, so put one where you want it, usually at the top of the form. If there's none, one is created at the top of the `<form>`. The summary has `role="alert"` and is hidden while there are no errors.

## Editing an existing object

`data-source="Type:id"` fills the form from that object in the store and sends `PATCH` (unless the endpoint sets a method), with the id as the URL's `:id`:

```html
<a-form data-source="Account:42" data-endpoint="updateAccount">
  <form>
    <label for="name">Name</label> <input id="name" name="name" required>
    <button>Save</button>
  </form>
</a-form>
```

If the object isn't in the store yet and its type has an `endpoint` (see [data](../data.md)), it's fetched, and the form is filled when it arrives. Later changes to the object don't overwrite what the user is typing. The saved response goes back into the store, so every view of the account updates.

## Without an endpoint

Leave out `data-endpoint` to handle valid data yourself. The form validates as usual, then emits `submit-valid` with the values:

```ts
form.on('submit-valid', async ({ data }) => {
  await api.post('/feedback', data);
  toast('Thanks!', 'success');
});
```

## Other controls

- **Checkboxes** submit `true` or `false`.
- **`<select>` and `<textarea>`** work like inputs.
- **Form-associated custom elements**, such as [`<a-combobox>`](combobox.md), count as controls when they have a `name`.
- **Rich text:** add `data-rich-text` to a control bound as rich text.
- Buttons and controls without a `name` are skipped.

Add `data-reset` to clear the form after a successful submit.

## API reference

### Form

The `<a-form>` element class. Exported from `arethesis/components` and `arethesis/components/form`. It extends [Component](../components.md). It needs a `<form>` child; without one it logs an error and does nothing.

```ts
class Form extends Component {
  values(): DataRecord;
  validate(): Promise<boolean>;
  submit(): Promise<void>;
}
```

| Method | Description |
| --- | --- |
| `values()` | The current value of every named field, as a `DataRecord` (from `arethesis/core`) |
| `validate()` | Validate every field and show errors. Resolves to whether the form is valid |
| `submit()` | Validate and submit, as pressing the submit button does |

Attributes:

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `data-endpoint` | endpoint name | none | Where to send the values. Without it, `submit-valid` is emitted instead |
| `data-type` | string | the endpoint's `type` | The type the response is stored as |
| `data-source` | `Type:id` | none | Fill the form from this object and update it (`PATCH` to `:id`) |
| `data-reset` | boolean | off | Reset the form after a successful submit |

Attributes on controls:

| Attribute | Description |
| --- | --- |
| `name` | Required for a control to be included |
| `required`, `type`, `minlength`, `maxlength`, `min`, `max`, `pattern` | Become validation rules |
| `data-rules` | Extra rules, as a JSON array of `{ type, params?, message? }` |
| `data-rich-text` | Bind the control as rich text |

Elements:

| Element | Description |
| --- | --- |
| `[data-error-summary]` | Where the list of errors goes when a submit fails validation. Created if missing |

Events:

| Event | Detail | When |
| --- | --- | --- |
| `submit-success` | `FormSubmitSuccessDetail`: `{ data: DataRecord, result: DataRecord \| undefined }` | The endpoint accepted the values. `result` is the stored response, or `undefined` for an empty one |
| `submit-error` | `FormSubmitErrorDetail`: `{ error: Error }` | The request failed, or `data-endpoint` names no registered endpoint. 422 and 400 field errors are already shown on the inputs |
| `submit-valid` | `FormSubmitValidDetail`: `{ data: DataRecord }` | The form is valid and has no `data-endpoint` |

The detail types are exported from `arethesis/components`, for typed listeners: `form.on<FormSubmitSuccessDetail>('submit-success', ({ result }) => …)`.
