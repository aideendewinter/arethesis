# Combobox

`<a-combobox>` is a text field with a list of suggestions, for when a `<select>` has too many options or the options come from a search. It follows the WAI-ARIA combobox pattern with list autocomplete. It's a form control: it submits its value under its `name` in a native `<form>` or `<a-form>`, and `required`, form reset and `<label for>` work.

```ts
import 'arethesis/components/combobox';
```

## Options in the markup

Write the options as `<option>` children. They're there before scripts run, so the page has something to show.

```html
<label for="polis">Home polis</label>
<a-combobox id="polis" name="polis" placeholder="Type to search" required>
  <option value="athens">Athens</option>
  <option value="sparta" selected>Sparta</option>
  <option value="corinth" disabled>Corinth</option>
</a-combobox>
```

When it connects, the element replaces its children with a text input and a listbox. The starting value is the `value` attribute, or the `<option selected>`. Typing filters the options with fuzzy matching (case and accents ignored) and highlights the letters that matched.

## Options from code

Pass a list of strings or option objects as the `source`:

```ts
const combobox = document.querySelector('a-combobox')!;
combobox.configure({
  source: [
    'Athens',
    { value: 'spa', label: 'Sparta', keywords: 'Lacedaemon' },
    { value: 'cor', label: 'Corinth', disabled: true },
  ],
});
```

`keywords` are matched but never shown, so "Lacedaemon" finds Sparta.

## Searching as you type

For large or remote data, search instead. Give an endpoint you configured in `http.endpoints`, and the query is sent in the `q` parameter (or `param`):

```ts
combobox.configure({
  source: { endpoint: 'searchPeople', param: 'q', params: { active: true } },
  valueField: 'id',
  labelField: 'name',
});
```

The endpoint's data should be an array. Each item becomes an option: a string is its own value, an object with a string `value` is used as is (unless you set `valueField`), and other objects use `valueField` (default `id`) and `labelField` (default `name`, then `label`, then `title`). The original object is kept as the option's `data`.

Or write the search yourself. The function gets the query and an `AbortSignal` that aborts when a newer search starts:

```ts
combobox.configure({
  source: async (query, signal) => {
    const response = await fetch(`/cities?q=${encodeURIComponent(query)}`, { signal });
    return response.json(); // strings, options, or objects
  },
  minChars: 2,
  debounce: 300,
});
```

Searches wait `debounce` ms (default 200) after the last keystroke and need `minChars` characters (default 1). A slower, older search never replaces a newer one's results. The input is `aria-busy` while a search runs, and the number of results is announced. If the search throws, the list shows `emptyText` and `combobox:error` fires.

## Picking and leaving

- Enter or a click picks the active option. The input shows its label and the element's `value` becomes its `value`.
- Leaving the field without picking restores the current choice's label. If the text matches an option's label exactly (ignoring case), that option is picked. Clearing the text clears the value.
- With `allowCustom: true`, the typed text becomes the value when you press Enter or leave the field, unless it matches an option's label, in which case that option's value is used.

```ts
combobox.addEventListener('change', () => console.log(combobox.value, combobox.label));
combobox.on('combobox:select', ({ value, label, data }) => showPerson(data));
```

The element fires `input` and `change` when its value changes from the user (setting `value` from code fires nothing). The inner input's own `input` and `change` events don't escape.

## Keyboard

| Key | Action |
| --- | --- |
| Down | Open the list and move to the next option; disabled options are skipped |
| Alt+Down | Open the list without moving |
| Up | Move to the previous option |
| Enter | Pick the active option; with `allowCustom`, accept the typed text |
| Escape | Close the list. When it's closed, clear the text and the value (with `allowCustom`, a second Escape clears) |
| Tab | Close the list and move on |

## Accessibility

- The input has `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded` and `aria-controls`, and points at the active option with `aria-activedescendant`, so focus never leaves the input.
- The list is a `role="listbox"` of `role="option"` items with `aria-selected` and `aria-disabled`.
- `<label for="id">` names the inner input. An `aria-label` on the element is copied to the input and the list.
- `required` sets `aria-required`, and the field gets `aria-invalid` once the user has left it empty.
- The list is placed with the popup helper, so it isn't clipped by scrolling containers.

## API reference

### Combobox

```ts
class Combobox<T extends object = DataRecord> extends FormAssociatedComponent<string>
```

The `<a-combobox>` element. `T` is the shape of the objects a search source returns, which arrive as an option's `data`. `DataRecord` is the framework's default type for store and form data, exported from `arethesis/core`. Exported from `arethesis/components/combobox` and `arethesis/components`.

```ts
import type { Combobox, ComboboxEvents } from 'arethesis/components';

interface Person { id: number; name: string; email: string }

const people = document.querySelector<Combobox<Person>>('#person')!;
people.on<ComboboxEvents<Person>['combobox:select']>('combobox:select', ({ data }) => console.log(data?.email));
```

#### Attributes

| Attribute | Description |
| --- | --- |
| `name` | The form field name |
| `value` | The starting value (read when the element is first connected) |
| `placeholder` | The input's placeholder. Can change at any time |
| `required` | A value is needed for the form to be valid |
| `disabled` | Disables the input and closes the list. Can change at any time; a disabled `<fieldset>` also disables it |
| `aria-label` | An accessible name, when there's no `<label for>` |

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `configure(config)` | `(config: ComboboxConfig<T>) => void` | Set the source and options. Merges with earlier calls. Can be called before or after the element is connected |
| `value` | `string` | The picked option's value, or `''`. Setting it doesn't fire events |
| `label` | `string` (read-only) | The text shown for the current value |
| `options` | `ComboboxOption<T>[]` (read-only) | The options currently in the list |
| `open` | `boolean` (read-only) | Whether the list is showing |
| `name`, `required`, `disabled` | | Reflect the attributes |
| `form` | `HTMLFormElement \| null` | The form it belongs to |
| `validity`, `validationMessage`, `willValidate` | | As on an `<input>` |
| `checkValidity()`, `reportValidity()` | `() => boolean` | As on an `<input>` |
| `setCustomValidity(message)` | `(message: string) => void` | Set an error of your own, or clear it with `''` |
| `focus()` | | Focuses the inner input |
| `on(event, handler)` | | Listen for an event; returns a function that stops |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `combobox:select` | `{ value: string, label: string, data: T \| undefined }` | An option is picked. `data` is the object a search returned it from |
| `combobox:error` | `{ error: Error }` | A search failed. A rejection that isn't an `Error` is wrapped in one, with the value as its `cause` |
| `input`, `change` | | The value changed from the user |

### ComboboxConfig

```ts
interface ComboboxConfig<T extends object = DataRecord> {
  source?: ComboboxSource<T>;
  valueField?: string;
  labelField?: string;
  debounce?: number;
  minChars?: number;
  allowCustom?: boolean;
  limit?: number;
  emptyText?: string;
}
```

Options for `configure()`. Exported as a type from `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `source` | `ComboboxSource<T>` | the `<option>` children | Options, a search function, or an endpoint to search |
| `valueField` | `string` | `'id'` | For objects from a search: the field (or dotted path) holding the value |
| `labelField` | `string` | `name`, then `label`, then `title` | For objects from a search: the field shown |
| `debounce` | `number` | `200` | Milliseconds to wait after typing before searching. Local options aren't debounced |
| `minChars` | `number` | `1` (`0` for local options) | Characters needed before searching. Below it, a search source closes the list |
| `allowCustom` | `boolean` | `false` | Accept text that isn't one of the options as the value |
| `limit` | `number` | `50` | Most options shown |
| `emptyText` | `string` | `'No matches'` | Shown (and announced) when nothing matches |

### ComboboxOption

```ts
interface ComboboxOption<T extends object = DataRecord> {
  value: string;
  label?: string;
  keywords?: string;
  disabled?: boolean;
  data?: T;
}
```

One option. Exported as a type from `arethesis/components`.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | | The value submitted with the form |
| `label` | `string` | the `value` | The text shown and matched |
| `keywords` | `string` | | Extra text that matches, shown nowhere |
| `disabled` | `boolean` | `false` | Shown, but can't be picked |
| `data` | `T` | | The object it came from, for a search source |

### ComboboxSource

```ts
type ComboboxSource<T extends object = DataRecord> =
  | Array<string | ComboboxOption<T>>
  | ((query: string, signal: AbortSignal) => Promise<Array<string | ComboboxOption<T> | T>>)
  | { endpoint: string; param?: string; params?: Params };
```

Where options come from. Exported as a type from `arethesis/components`.

| Form | Description |
| --- | --- |
| An array | Fixed options, filtered locally |
| A function | Called with the query and an `AbortSignal`; returns strings, options or objects |
| `{ endpoint, param, params }` | Calls a configured endpoint with `params` plus the query in `param` (default `'q'`) |

### ComboboxEvents

```ts
interface ComboboxEvents<T extends object = DataRecord> {
  'combobox:select': { value: string; label: string; data: T | undefined };
  'combobox:error': { error: Error };
}
```

The element's events, by name, with their `detail`. Use it to type a listener, as in `on<ComboboxEvents['combobox:select']>(…)`. Exported as a type from `arethesis/components`.
