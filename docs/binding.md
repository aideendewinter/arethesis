# Binding and validation

`DataBinder` connects data to DOM elements. It writes each field into the elements that show it, patches only what changed on updates, reads edits back from inputs, and validates them. Components use it for you; you can also use it directly through `app.binder`:

```ts
const handle = app.binder.bind(element, person, {
  fields: {
    name: {},                                                  // [data-bind="name"]
    salary: { displayType: 'currency', currency: 'EUR' },
    joined: { displayType: 'date', format: 'D MMM YYYY' },
    site: { displayType: 'link', linkText: 'Website' },
    email: { displayType: 'link', href: v => `mailto:${v}` },
    avatar: { selector: '.avatar', attribute: 'src' },
    bio: { displayType: 'html' },                              // sanitized
    role: { displayType: 'badge' },                            // <span class="badge" data-value="…">
  },
});
handle.update(nextPerson); // only changed fields touch the DOM
handle.unbind();
```

Everything on this page is exported from both `arethesis` and `arethesis/core`. The value types used in signatures (`DataValue`, `DataRecord`, `JsonPrimitive`) are the shared ones from the same entry points.

## Fields and targets

Each key in `fields` is a field. By default:

- **Data:** the key is the path in the data. Set `field` to read a dotted path instead, for example `{ field: 'address.city' }`.
- **Targets:** the field is written to every element matching `[data-bind="<key>"]` inside the bound element, and to the bound element itself if it matches. Set `selector` to choose other elements.
- **Updates:** `update(data)` compares each field's value with the last one (deeply) and skips unchanged fields.

```html
<article id="card">
  <h2 data-bind="name"></h2>
  <span class="city"></span>
  <img class="avatar" alt="">
</article>
```

```ts
app.binder.bind(document.querySelector('#card')!, person, {
  fields: {
    name: {},
    city: { field: 'address.city', selector: '.city' },
    avatar: { selector: '.avatar', attribute: 'src' },
  },
});
```

## Display types

`displayType` decides how a value is shown in an element that isn't an input. The default is `text`.

| Type | Shows | Options |
| --- | --- | --- |
| `text` | The value as text (`textContent`) | `format`, `emptyText` |
| `html` | Sanitized markup. The raw value is used; `format` is ignored | `trusted` |
| `date` | A localized date | `format` (pattern), `locale`, `intl`, `emptyText` |
| `datetime` | A localized date and time | `format` (pattern), `locale`, `intl`, `emptyText` |
| `time` | A localized time, like `9:05 AM` | `format` (pattern), `locale`, `intl`, `emptyText` |
| `relative` | "3 minutes ago", "in 2 days", kept current | `locale`, `live`, `emptyText` |
| `currency` | A localized amount | `currency` (default `'USD'`), `locale`, `intl`, `emptyText` |
| `number` | A localized number | `locale`, `intl`, `emptyText` |
| `percent` | A localized percentage; `0.25` shows as `25%` | `locale`, `intl`, `emptyText` |
| `boolean` | `Yes` or `No` | `booleanLabels` |
| `image` | Sets `src` on an `<img>`, or puts an `<img alt="" loading="lazy">` inside any other element. The URL is sanitized | |
| `link` | Sets `href` and text on an `<a>`, or puts an `<a>` inside any other element. The URL is sanitized | `href`, `linkText`, `format` |
| `tag`, `badge` | `<span class="tag">` or `<span class="badge">` with `data-value`, or nothing when empty | `format`, `emptyText` |
| `tags` | One `<span class="tag" data-value>` per item. Arrays are used as they are; strings are split on commas | |

Common options:

- **`format`:** a function `(value, data) => string`, used for any display type (it runs before `emptyText` is considered, so it also gets empty values). Or, for `date`, `datetime` and `time`, a pattern string. Pattern tokens are `YYYY YY MM M DD D HH H hh h mm ss A`; wrap literal text in brackets, as in `'D MMM [at] HH:mm'`.
- **`emptyText`:** shown when the value is `null`, `undefined`, `''`, an invalid date or not a number.
- **`locale`:** the `Intl` locale. Defaults to the page's `<html lang>`, else `'en-US'`.
- **`intl`:** extra `Intl.NumberFormat` or `Intl.DateTimeFormat` options, for example `{ maximumFractionDigits: 0 }` or `{ dateStyle: 'long' }`.
- **`visible: (value, data) => boolean`:** sets the target's `hidden` attribute when it returns `false`.
- **`attribute`:** writes the formatted value to an attribute instead of the content.

```ts
fields: {
  total: { displayType: 'currency', currency: 'EUR', intl: { maximumFractionDigits: 0 } },
  progress: { displayType: 'percent' },
  due: { displayType: 'date', format: 'D MMM YYYY', emptyText: 'No due date' },
  archived: { displayType: 'boolean', booleanLabels: ['Archived', 'Active'] },
  discount: { visible: v => Number(v) > 0 },
}
```

### Links

On an `<a>`, `link` sets `href` and replaces the text with `linkText`, or with the formatted value. Add `data-keep-text` to the anchor to keep its text (unless `linkText` is set). On any other element, the content is replaced with a new `<a>`, or with plain text when the URL is unsafe or empty.

```html
<a data-bind="email" data-keep-text>Send an email</a>
```

```ts
fields: { email: { displayType: 'link', href: v => `mailto:${v}` } }
```

### Relative times

`relative` times stay current on their own: "now" becomes "1 minute ago", then "2 minutes ago", and so on.

- **Timing:** one shared timer serves every field on the page. It refreshes every 5 seconds for times less than a minute away, every 15 seconds within the hour, every 5 minutes within the day, and hourly after that.
- **Background tabs:** a tab that was hidden catches up as soon as it's shown again.
- **Cleanup:** elements are forgotten once they leave the page.
- **Markup:** on a `<time>` element, the `datetime` attribute is set too. The exact date and time is shown as a hover `title`, unless your template sets its own.
- **Opting out:** set `live: false` on a field to stop it updating. A `format` function also turns it off.

```html
<time data-bind="updatedAt"></time>
```

```ts
fields: { updatedAt: { displayType: 'relative' } }
```

### Attributes and safety

Display values are written with safe DOM APIs, never by concatenating HTML:

- **Text** goes through `textContent`.
- **URLs** written to `href`, `src`, `action`, `formaction`, `poster`, `srcset`, `background`, `ping` or `xlink:href` (directly or through `attribute`) are sanitized: `javascript:` and similar schemes are dropped, and the attribute is removed.
- **Event handler attributes** (`on…`) are never written, and neither is a `style` value containing `url(` or `expression`.
- **`html`** is sanitized with an allowlist unless you set `trusted: true`. Only trust markup you produced yourself. See [Security](security.md).

## Inputs

When a target is an `<input>`, `<textarea>`, `<select>`, a form-associated custom element (see `isFormAssociated`) or a `contenteditable` element, the field fills it instead of setting its text. The input type is inferred from the element, or set with `inputType`:

| Input type | Inferred from | Filled with | Read as |
| --- | --- | --- | --- |
| (radio) | `type="radio"` | checks the radio whose value matches | the checked radio's value, or `null` |
| `text` | any other input, and form-associated elements | `String(value)`, or `''` | the string |
| `textarea` | `<textarea>` | `String(value)` | the string |
| `number` | `type="number"` and `type="range"` | `String(value)` | a number, or `null` when empty |
| `range` | (set it explicitly) | `String(value)` | a number, or `null` when empty |
| `checkbox`, `toggle` | `type="checkbox"` | `checked = Boolean(value)` | a boolean |
| `select` | `<select>` | `String(value)` | the string |
| `multiselect` | `<select multiple>` | selects options whose value is in the array | an array of strings |
| `date` | `type="date"` | `YYYY-MM-DD` in local time | the string `YYYY-MM-DD` |
| `datetime` | `type="datetime-local"` | `YYYY-MM-DDTHH:mm` in local time | the string |
| `tags` | (set it explicitly) | the array joined with `, ` | an array, split on commas and trimmed |
| `rich-text` | (set it explicitly, on a `contenteditable` element) | sanitized `innerHTML` | sanitized `innerHTML` |
| `email`, `url`, `tel`, `password`, `color` | (set it explicitly) | `String(value)` | the string |

Other `contenteditable` elements are filled and read as text. Use `parse` to convert what's read, for example `{ parse: raw => Number(raw) }`.

### Radio buttons

Give every radio in a group the same `data-bind` (or a `selector` that matches them all). The radio whose `value` equals `String(value)` is checked, and the others are unchecked; their `value` attributes are never changed. Reading gives the checked radio's value as a string, or `null` when none is checked. The group is validated as one input, and its error is shown on the first radio.

```html
<fieldset>
  <legend>Plan</legend>
  <label><input type="radio" name="plan" value="free" data-bind="plan"> Free</label>
  <label><input type="radio" name="plan" value="pro" data-bind="plan"> Pro</label>
</fieldset>
```

```ts
fields: { plan: { twoWay: true, validation: { rules: [{ type: 'required' }] } } }
```

## Two-way binding

Inputs are filled from data. With `twoWay: true`, valid edits are passed to `onChange` (components write them back to the store and emit `data-change`):

```ts
app.binder.bind(form, person, {
  fields: {
    name: { twoWay: true },
    birthday: { twoWay: true },                       // <input type="date"> handled in local time
    tags: { inputType: 'tags', twoWay: true },        // "a, b" ⇄ ['a', 'b']
    bio: { inputType: 'rich-text', twoWay: true },    // contenteditable, sanitized
  },
  onChange: (field, value) => save(field, value),
});
```

- **When:** on every `input` and `change` event. `onChange` gets the field's data path (its `field`, or the key) and the value read from the input.
- **With validation:** a value is only passed on once it's valid. Between validation triggers (for example while typing, with the default `validateOn`), the value is checked without showing errors: synchronous rules decide at once, and if a rule is async the value is passed on only after it resolves as valid. A newer edit cancels a pending check.
- **Typing is safe:** a focused two-way input is never overwritten by incoming updates while the user is typing.

To read every input at once, call `handle.values()`. It returns the current value of each field by key, read from its input, or from the data for fields without one.

## Validation

Add `validation` to a field to check its input:

```ts
fields: {
  email: { validation: { label: 'Email', rules: [{ type: 'required' }, { type: 'email' }] } },
  password: { validation: { rules: [{ type: 'minLength', params: { min: 8 } }] } },
  confirm: { validation: { rules: [{ type: 'equals', params: { field: 'password' }, message: 'Passwords don’t match' }] } },
},
validateOn: ['blur', 'change'],   // default; fields also revalidate on input once they've shown an error
showErrorSummary: true,           // renders into [data-error-summary] (created if missing)
onValidationError: errors => {},
```

- **Order:** rules run in order, and the first failure is the field's error. Rules with `when: data => boolean` only run when it returns `true`; `data` holds the current values of every bound field.
- **When:** on the events in `validateOn` (`blur`, `change`, `input` and `submit`; see [Validating on submit](#validating-on-submit)). Once a field has shown an error or been blurred, it's also checked on `input`, debounced by `debounce` ms (default 300). `blur` and `change` validate at once.
- **Busy state:** the input has `aria-busy="true"` while its rules run, which matters for async validators.
- **Everything at once:** `await handle.validate()` validates every field with rules, shows their errors and the summary, calls `onValidationError` if anything failed, and returns `{ valid, errors }`.

```ts
form.addEventListener('submit', async e => {
  e.preventDefault();
  const { valid } = await handle.validate();
  if (valid) await app.fetch('updatePerson', { id: person.id, ...handle.values() });
});
```

### Validating on submit

Add `'submit'` to `validateOn` to have the binder check the form before it submits. It works when the bound element is a `<form>` or sits inside one:

```ts
app.binder.bind(form, person, {
  fields: {
    email: { validation: { label: 'Email', rules: [{ type: 'required' }, { type: 'email' }] } },
    username: { validation: { rules: [{ type: 'required' }, { type: 'usernameAvailable' }] } },
  },
  validateOn: ['submit'],
  showErrorSummary: true,
});

form.addEventListener('submit', e => {
  e.preventDefault();
  void app.fetch('updatePerson', { id: person.id, ...app.binder.values(form) });
});
```

- **What happens:** the submit is stopped, every field with rules is validated (sync and async), and errors and the summary are shown, just as with `validate()`. If everything is valid, the form is submitted again with the same submit button, and that submission goes through without being validated twice.
- **Your submit handlers only see valid submits:** the binder listens in the capture phase and stops the first submit event, so handlers on the form (and above it) run only for the approved one.
- **Repeated clicks:** submits while a validation is running are ignored.
- **With only `'submit'`:** fields aren't validated while typing or on blur. Once a submit has shown a field's error, that field revalidates as the user types, so the error clears when it's fixed.
- **Combine it** with other triggers, for example `['blur', 'change', 'submit']`.
- **`<a-form>`** has its own submit handling and doesn't use this trigger; see [the form](kit/form.md).

### How errors are shown

When a field fails:

- the input gets the `is-invalid` class and `aria-invalid="true"`;
- its message goes into an error element, linked with `aria-describedby` and marked `aria-live="polite"`.

The error element is the first of: a `.field-error` element the input's `aria-describedby` already points at; an element with `data-error-for="<field key>"` in the same `<form>` (or `[data-form]` element, or the page); or a new `<div class="field-error">` inserted right after the input. When the field becomes valid, a generated element is removed, and your own is emptied and hidden.

```html
<label for="email">Email</label>
<input id="email" data-bind="email">
<p data-error-for="email"></p>
```

### Error summary

With `showErrorSummary: true`, `validate()` lists every error in the bound element's `[data-error-summary]`. Pass a selector string to use another element inside the bound element. If none is found, a `<div data-error-summary>` is created at the top of the bound element, and later calls reuse it.

The summary gets `role="alert"`, a heading ("Please fix 2 errors:") and one link per error that focuses its input. Each message is prefixed with the field's `label` unless it already mentions it. The summary is hidden when there are no errors. The kit theme styles `.field-error`, `.is-invalid` and `[data-error-summary]`; see [Theming](kit/theming.md).

### Built-in validators

Every built-in validator except `required` and `equals` accepts an empty value (`null`, `undefined`, `''` or `[]`), so combine them with `required` when the field is mandatory.

| Validator | Params | Passes when | Default message |
| --- | --- | --- | --- |
| `required` | | Strings aren't blank after trimming; booleans are `true`; anything else isn't empty | This field is required |
| `email` | | The value looks like `name@domain.tld` | Enter a valid email address |
| `url` | | It parses as an `http:` or `https:` URL | Enter a valid URL |
| `phone` | | Only digits, spaces, `+ - ( ) .`, with 7 to 15 digits | Enter a valid phone number |
| `minLength` | `min` | Length is at least `min` (item count for arrays) | Must be at least {min} characters |
| `maxLength` | `max` | Length is at most `max` (item count for arrays) | Must be at most {max} characters |
| `numeric` | | It's a number | Must be a number |
| `integer` | | It's a whole number | Must be a whole number |
| `min` | `min` | It's a number ≥ `min` | Must be at least {min} |
| `max` | `max` | It's a number ≤ `max` | Must be at most {max} |
| `between` | `min`, `max` | It's a number from `min` to `max`, inclusive | Must be between {min} and {max} |
| `pattern` | `pattern` (`RegExp` or string), `flags` | The pattern matches | Invalid format |
| `oneOf` | `values` (array) | `values` includes it (strict equality) | Choose a valid option |
| `equals` | `field` | It's strictly equal to the other field's value | Must match {field} |
| `date` | | It parses as a date | Enter a valid date |
| `custom` | `fn: (value, ctx) => result` | `fn` passes (same results as a validator) | Invalid value |

```ts
rules: [
  { type: 'required' },
  { type: 'pattern', params: { pattern: '^[A-Z]{2}\\d{4}$' }, message: 'Use two letters and four digits' },
  { type: 'custom', params: { fn: (v, { data }) => v !== data.username || 'Don’t reuse your username' } },
  { type: 'required', when: data => data.country === 'US', message: '{label} is required in the US' },
]
```

### Messages

The message for a failed rule is the first of: the rule's `message`, the (non-empty) message the validator returned, and the validator's default. It can use placeholders:

- **`{label}`:** the field's `validation.label`, or its key.
- **`{param}`:** any of the rule's `params`, for example `{min}`. Note that `{field}` in `equals` is the other field's key, so give it a `message` if keys aren't readable.

Placeholders with no value are left as they are.

### Translations

Replace the default messages for the whole app:

```ts
await app.init({
  validation: { messages: { required: 'Obligatoire', email: 'Adresse e-mail invalide', minLength: 'Au moins {min} caractères' } },
});

app.validation.setMessage('maxLength', 'Au plus {max} caractères');
```

### Your own validators

```ts
app.validation.registerValidator('companyEmail',
  value => !value || String(value).endsWith('@example.org'),
  { message: 'Use your company address' });

app.validation.registerValidator('available', async (value, params, { signal }) => {
  const res = await fetch(`/api/check?u=${value}`, { signal });
  return (await res.json()).available || 'That one is taken';
});
```

Then use them by name: `rules: [{ type: 'companyEmail' }]`.

- **Results:** validators return `true`/`false`, an error message, or `{ valid, message }`, synchronously or asynchronously. An empty string counts as valid, as with `setCustomValidity('')`.
- **Empty values:** let them pass unless your validator is about presence, so it combines with `required`.
- **Stale results:** `signal` aborts when a newer value is being checked, and a superseded result is discarded.
- **Errors:** a validator that throws fails with the error's message.
- **Unknown names:** a rule naming an unregistered validator is skipped with a console warning.
- **Replacing:** registering an existing name replaces it, built-ins included.

For server checks (username available, unique values, email domains) with debouncing and fail-open handling built in, use the [async-validators plugin](plugins.md).

### Validating without the DOM

`app.validation` works on plain data too, for example on the server's side of a form or before an API call:

```ts
const result = await app.validation.validateAll(
  { email: 'alice@', age: 17 },
  {
    email: { label: 'Email', rules: [{ type: 'required' }, { type: 'email' }] },
    age: { rules: [{ type: 'min', params: { min: 18 } }] },
  },
);
// { valid: false, errors: [{ field: 'email', rule: 'email', message: 'Enter a valid email address' }, …] }
```

## API reference

### DataBinder

```ts
class DataBinder {
  constructor(validationEngine?: ValidationEngine);
  readonly validationEngine: ValidationEngine;
  bind<D extends BindableData = DataRecord>(element: Element, data: D, config: BindConfig<D>): BindingHandle<D>;
  getHandle<D extends BindableData = DataRecord>(element: Element): BindingHandle<D> | undefined;
  update<D extends BindableData = DataRecord>(element: Element, data: D): void;
  unbind(element: Element): void;
  validate(element: Element): Promise<ValidationResult>;
  values(element: Element): DataRecord;
  applyValue<D extends BindableData = DataRecord>(target: Element, value: DataValue, config: FieldBindConfig<D>, data?: D): void;
  format<D extends BindableData = DataRecord>(value: DataValue, config: FieldBindConfig<D>, data?: D): string;
  readValue<D extends BindableData = DataRecord>(target: Element, config: FieldBindConfig<D>): DataValue;
  showFieldError(element: Element, error: ValidationError): void;
  clearFieldError(element: Element): void;
}
```

Renders data into elements and wires up inputs. The app's binder is `app.binder`, which shares `app.validation`. Exported from `arethesis` and `arethesis/core`.

`D` is the type of the bound data. It's inferred from `data`, and the field callbacks (`format`, `visible`, `href`) get it as their second argument. When later updates have a different shape than the first data (for example, you bind `{}` and fill it in later), name the type: `binder.bind<Person>(form, {}, config)`.

```ts
interface Person { name: string; email: string; salary: number }

const handle = app.binder.bind<Person>(card, person, {
  fields: {
    name: {},
    salary: { displayType: 'currency', visible: (value, data) => data.salary > 0 },
  },
});
handle.update({ ...person, salary: 0 }); // checked against Person
```

| Member | Description |
| --- | --- |
| `constructor(validationEngine?)` | Uses the given engine, or a new `ValidationEngine`. |
| `validationEngine` | The engine used for field validation. |
| `bind(element, data, config)` | Find each field's targets, attach input listeners, render `data` and return a handle. Binding an element again replaces its earlier binding. Targets are found once, at bind time. |
| `getHandle(element)` | The handle of an element's live binding, or `undefined`. |
| `update(element, data)` | Patch the targets with new data. Unchanged fields and focused two-way inputs are skipped. |
| `unbind(element)` | Remove listeners, pending validation timers and runs. The DOM is left as it is. |
| `validate(element)` | Validate every field with rules; see [Validation](#validation). Resolves `{ valid: true, errors: [] }` for an unbound element. |
| `values(element)` | Current values by field key: from each field's input, or from the data. |
| `applyValue(target, value, config, data?)` | Write one value to one element, as a binding would. |
| `format(value, config, data?)` | The display string for a value, as used for text, attributes and link text. |
| `readValue(target, config)` | Read an input's current value, after `parse`. For a radio button, its value if it's checked, else `null`. |
| `showFieldError(element, error)` | Mark an input invalid and show `error.message` next to it. |
| `clearFieldError(element)` | Remove an input's error state and message. |

### BindingHandle

```ts
interface BindingHandle<D extends BindableData = DataRecord> {
  update(data: D): void;
  validate(): Promise<ValidationResult>;
  values(): DataRecord;
  unbind(): void;
}
```

Returned by `DataBinder.bind()`. Each method calls the `DataBinder` method of the same name for the bound element. Exported as a type from `arethesis` and `arethesis/core`.

### BindConfig

```ts
interface BindConfig<D extends BindableData = DataRecord> {
  fields: Record<string, FieldBindConfig<D>>;
  itemTemplate?: string;
  emptyTemplate?: string;
  loadingTemplate?: string;
  errorTemplate?: string;
  itemsSelector?: string;
  infiniteScroll?: boolean | { threshold?: number; root?: 'self' | 'viewport' };
  virtualize?: boolean | 'window' | 'css' | VirtualizeOptions;
  validateOn?: ValidationTrigger[];
  showErrorSummary?: boolean | string;
  onValidationError?: (errors: ValidationError[]) => void;
  onChange?: (field: string, value: DataValue) => void;
}
```

The list options are used by component list bindings; see [Binding to a list](components.md).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `fields` | `Record<string, FieldBindConfig>` | required | The fields to bind, by key. |
| `itemTemplate` | `string` | `'item'` | Template id rendered for each list item. |
| `emptyTemplate` | `string` | | Template id shown when a loaded list is empty. |
| `loadingTemplate` | `string` | | Template id shown while an empty list loads. |
| `errorTemplate` | `string` | | Template id shown when an empty list fails to load. Supports `[data-error-message]` and `[data-retry]`. |
| `itemsSelector` | `string` | `'[data-items]'`, else the component | Container for list items. |
| `infiniteScroll` | `boolean \| { threshold?, root? }` | off | Load the next page when the end of the list scrolls into view. |
| `infiniteScroll.threshold` | `number` | `300` | Start loading when the end is this many px below the visible area. |
| `infiniteScroll.root` | `'self' \| 'viewport'` | `'viewport'` | Use `'self'` when the component itself scrolls. |
| `virtualize` | `boolean \| 'window' \| 'css' \| VirtualizeOptions` | off | Keep long lists light. `true` means `'window'`. |
| `validateOn` | `ValidationTrigger[]` | `['blur', 'change']` | When fields validate. Fields also revalidate on input once they've shown an error. |
| `showErrorSummary` | `boolean \| string` | `false` | Render an error summary on `validate()`: `true` for `[data-error-summary]`, or a selector. |
| `onValidationError` | `(errors) => void` | | Called when `validate()` finds errors. |
| `onChange` | `(field, value) => void` | | Called with valid edits of `twoWay` fields. `field` is the data path. Components provide one that writes to the store if you don't. |

### FieldBindConfig

```ts
interface FieldBindConfig<D extends BindableData = DataRecord> {
  field?: string;
  selector?: string;
  displayType?: DisplayType;
  inputType?: InputType;
  format?: string | FieldCallback<D, string>;
  parse?: (raw: InputValue) => DataValue;
  attribute?: string;
  emptyText?: string;
  live?: boolean;
  visible?: FieldCallback<D, boolean>;
  locale?: string;
  currency?: string;
  intl?: Intl.NumberFormatOptions & Intl.DateTimeFormatOptions;
  booleanLabels?: [string, string];
  trusted?: boolean;
  linkText?: string;
  href?: FieldCallback<D, string>;
  twoWay?: boolean;
  validation?: FieldValidationConfig;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `field` | `string` | the key | Dotted path in the data. |
| `selector` | `string` | `[data-bind="<key>"]` | Which elements show the field. |
| `displayType` | `DisplayType` | `'text'` | How the value is shown in non-input elements. |
| `inputType` | `InputType` | inferred | How the value is filled into and read from an input. |
| `format` | `string \| (value, data) => string` | | Formatter function, or a date pattern for `date`, `datetime` and `time`. |
| `parse` | `(raw: InputValue) => DataValue` | | Convert the value read from an input. |
| `attribute` | `string` | | Write the formatted value to this attribute instead of the content. URLs are sanitized. |
| `emptyText` | `string` | `''` | Shown for empty values. |
| `live` | `boolean` | `true` | For `relative`: keep the text current. |
| `visible` | `(value, data) => boolean` | | Hide the target with `hidden` when it returns `false`. |
| `locale` | `string` | `<html lang>`, else `'en-US'` | `Intl` locale. |
| `currency` | `string` | `'USD'` | ISO currency code for `currency`. |
| `intl` | `Intl.NumberFormatOptions & Intl.DateTimeFormatOptions` | | Extra `Intl` options. |
| `booleanLabels` | `[string, string]` | `['Yes', 'No']` | Labels for `true` and `false`. |
| `trusted` | `boolean` | `false` | For `html`: skip sanitizing. |
| `linkText` | `string` | the formatted value | For `link`: the link text. |
| `href` | `(value, data) => string` | the value | For `link`: build the URL. The result is sanitized. |
| `twoWay` | `boolean` | `false` | Pass valid input edits to `onChange`. |
| `validation` | `FieldValidationConfig` | | Rules for the field's input. |

### DisplayType

```ts
type DisplayType = 'text' | 'html' | 'date' | 'datetime' | 'time' | 'relative' | 'currency' | 'number' | 'percent' | 'boolean' | 'image' | 'link' | 'tag' | 'badge' | 'tags';
```

See [Display types](#display-types).

### InputType

```ts
type InputType = 'text' | 'textarea' | 'email' | 'url' | 'tel' | 'password' | 'number' | 'range' | 'color' | 'date' | 'datetime' | 'select' | 'multiselect' | 'checkbox' | 'toggle' | 'tags' | 'rich-text';
```

See [Inputs](#inputs) and [Radio buttons](#radio-buttons).

### BindableData

```ts
type BindableData = object | JsonPrimitive | undefined;
```

What a binding can show: usually an object (a `DataRecord`, or your own interface such as `Person`), or a single value. It's the constraint on the `D` type parameter of `bind()`, `BindConfig` and `FieldBindConfig`.

### FieldCallback

```ts
type FieldCallback<D, R> = (value: DataValue, data: D) => R; // with bivariant parameters
```

The type of `format`, `visible` and `href`: the field's value and the whole bound data. It's declared with method syntax, so a config written for your own data type (`FieldBindConfig<Person>`) still fits where any config is accepted.

### InputValue

```ts
type InputValue = string | number | boolean | string[] | null;
```

What an input gives before `parse`: a string for most inputs, a number (or `null` when empty) for `number` and `range`, a boolean for checkboxes, an array for `multiselect` and `tags`, and `null` for a radio group with nothing checked.

### VirtualizeOptions

```ts
interface VirtualizeOptions {
  mode?: 'window' | 'css';
  itemSize?: number;
  overscan?: number;
  scroller?: string;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `mode` | `'window' \| 'css'` | `'window'` | Render only visible items, or keep all and let CSS skip off-screen ones. |
| `itemSize` | `number` | measured from the first item | Item height in px. In `css` mode, sets `--ar-item-size`. |
| `overscan` | `number` | `8` | Items rendered beyond each edge of the screen. |
| `scroller` | `string` | `'viewport'` | What scrolls: a selector inside the component, `'self'`, or `'viewport'`. |

### ValidationTrigger

```ts
type ValidationTrigger = 'blur' | 'input' | 'change' | 'submit';
```

`blur`, `input` and `change` validate the field the event happened on. `submit` validates every field when the form is submitted and blocks the submission while anything is invalid; see [Validating on submit](#validating-on-submit).

### FieldValidationConfig

```ts
interface FieldValidationConfig {
  rules: ValidationRule[];
  debounce?: number;
  label?: string;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `rules` | `ValidationRule[]` | required | Rules, run in order. |
| `debounce` | `number` | `300` | Delay in ms before validating on `input`. |
| `label` | `string` | the field key | Name used for `{label}` and in the error summary. |

### ValidationRule

```ts
interface ValidationRule {
  type: string;
  params?: RuleParams;
  message?: string;
  when?: (data: DataRecord) => boolean;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `string` | required | Validator name: a built-in or one you registered. |
| `params` | `RuleParams` | `{}` | Passed to the validator and available as placeholders. |
| `message` | `string` | the validator's | Message that replaces the validator's own. |
| `when` | `(data) => boolean` | | Only run the rule when this returns `true`. |

### ValidatorFn

```ts
type ValidatorFn = (value: DataValue, params: RuleParams, context: ValidatorContext) => ValidatorResult | Promise<ValidatorResult>;
```

### RuleParams

```ts
type RuleParam = DataValue | RegExp | CustomValidator;
type RuleParams = Record<string, RuleParam>;
```

A rule's `params`: data values, a `RegExp` for `pattern`, or a function for `custom`.

### CustomValidator

```ts
type CustomValidator = (value: DataValue, context: ValidatorContext) => ValidatorResult | Promise<ValidatorResult>; // with bivariant parameters
```

The `fn` param of a `custom` rule. A function that expects a narrower value, such as `(v: number) => v > 5 || 'Too small'`, fits.

### ValidatorContext

```ts
interface ValidatorContext {
  field: string;
  rule: ValidationRule;
  data: DataRecord;
  signal?: AbortSignal;
}
```

| Property | Type | Description |
| --- | --- | --- |
| `field` | `string` | The field key being validated. |
| `rule` | `ValidationRule` | The rule being run. |
| `data` | `DataRecord` | All current values of the form or object. |
| `signal` | `AbortSignal` | Aborted when a newer validation of the same field starts. Not set by `validateFieldSync`. |

### ValidatorResult

```ts
type ValidatorResult = boolean | string | { valid: boolean; message?: string };
```

`true` passes, `false` fails with the default message, a non-empty string fails with that message, `''` passes, and `{ valid, message }` does either (an empty `message` falls back to the default).

### ValidationError

```ts
interface ValidationError {
  field: string;
  rule: string;
  message: string;
  pending?: boolean;
}
```

One failed rule: the field key, the rule's `type`, and the final message with placeholders filled in. `pending` is set only by `validateFieldSync(…, { async: 'pending' })`, for an async rule whose result isn't known yet; its `message` is `''`.

### ValidationResult

```ts
interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}
```

`valid` is `true` when `errors` is empty. There's at most one error per field.

### ValidationEngine

```ts
class ValidationEngine {
  registerValidator(name: string, fn: ValidatorFn, options?: { message?: string }): void;
  hasValidator(name: string): boolean;
  setMessage(name: string, message: string): void;
  validateField(field: string, value: DataValue, config: FieldValidationConfig, data?: DataRecord, signal?: AbortSignal): Promise<ValidationError | null>;
  validateFieldSync(field: string, value: DataValue, config: FieldValidationConfig, data?: DataRecord, options?: { async?: 'warn' | 'skip' | 'pending' }): ValidationError | null;
  validateAll(data: DataRecord, fields: Record<string, FieldValidationConfig>): Promise<ValidationResult>;
}
```

A registry of named validators that runs rules and builds messages. It starts with the built-ins. The app's engine is `app.validation`. Exported from `arethesis` and `arethesis/core`.

| Method | Description |
| --- | --- |
| `registerValidator(name, fn, options?)` | Add or replace a validator. `options.message` is its default message (default `'Invalid value'`). |
| `hasValidator(name)` | Whether a validator is registered under `name`. |
| `setMessage(name, message)` | Change a validator's default message, for example to translate it. Unknown names are ignored. |
| `validateField(field, value, config, data?, signal?)` | Run a field's rules in order and resolve the first error, or `null`. Resolves `null` once `signal` is aborted. |
| `validateFieldSync(field, value, config, data?, options?)` | The same, synchronously. A validator that returns a promise can't be awaited: with `options.async` set to `'warn'` (the default) it's skipped with a console warning, with `'skip'` it's skipped quietly, and with `'pending'` validation stops and returns an error with `pending: true` and an empty message. |
| `validateAll(data, fields)` | Validate `data[field]` for each entry in `fields`, in parallel. Errors keep the order of `fields`. |

### isFormAssociated

```ts
function isFormAssociated(el: Element): el is FormValueElement;

interface FormValueElement extends HTMLElement {
  value: string;
  readonly type?: string;
}
```

Whether `el` is a form-associated custom element with a `value` (its class has `static formAssociated = true`), such as a `FormAssociatedComponent` or `<a-combobox>`. It narrows `el` to `FormValueElement`. `DataBinder` treats such elements as inputs. Both are exported from `arethesis` and `arethesis/core`.

### formatRelative

```ts
function formatRelative(date: Date, locale?: string, now?: number): string;
```

Formats `date` relative to `now` (default `Date.now()`) with `Intl.RelativeTimeFormat` and `numeric: 'auto'`, in the largest unit that fits: "now", "3 minutes ago", "yesterday", "in 2 weeks". Months count as 30 days and years as 365. `locale` defaults to `'en-US'`. Exported from `arethesis` and `arethesis/core`.

```ts
formatRelative(new Date(Date.now() - 120_000));         // '2 minutes ago'
formatRelative(new Date(Date.now() + 86_400_000), 'fr'); // 'demain'
```

### RelativeTimeTicker

```ts
class RelativeTimeTicker {
  get size(): number;
  watch(target: Element, date: Date, locale: string): void;
  watchWith(target: Element, update: (now: number) => number): void;
  unwatch(target: Element): void;
  tick(now?: number): void;
  stop(): void;
}
```

Keeps elements showing relative times current with one timer. `DataBinder` uses the shared `relativeTimes` instance for `relative` fields, and [`<a-countdown>`](kit/countdown.md) uses it too. The timer pauses while the page is hidden, and everything is updated when it's shown again. You only need it to keep your own elements current. Exported from `arethesis` and `arethesis/core`.

| Member | Description |
| --- | --- |
| `size` | The number of elements being kept current. |
| `watch(target, date, locale)` | Keep `target`'s text set to `formatRelative(date, locale)`. Watching an element again replaces its date. |
| `watchWith(target, update)` | Keep `target` current with your own function. It's called now, then again after the number of ms it returns (an hour at most). |
| `unwatch(target)` | Stop updating `target`. The timer stops when nothing is left. |
| `tick(now?)` | Update every watched element now, and drop those no longer in the document. |
| `stop()` | Stop the timer and forget every element. |

```ts
import { relativeTimes } from 'arethesis';

const el = document.querySelector('#last-seen')!;
relativeTimes.watch(el, new Date(user.lastSeen), 'en-GB');
```

### relativeTimes

```ts
const relativeTimes: RelativeTimeTicker;
```

The ticker shared by every `DataBinder` and `<a-countdown>`. Exported from `arethesis` and `arethesis/core`.
