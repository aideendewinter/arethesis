# Plugins

A plugin bundles mixins, validators and lifecycle hooks under one name, so a feature can be added to an app in one line. Arethesis ships three: `date-utils`, `async-validators` and `rich-text`. This page covers using them, writing your own, and the plugin API.

## Using plugins

Add a plugin with `app.use()`, or list it in `init({ plugins })`:

```ts
import { getArethesis, dateUtilsPlugin } from 'arethesis';

const app = getArethesis();
app.use(dateUtilsPlugin());

await app.init({
  plugins: ['rich-text', { plugin: 'async-validators', options: { debounce: 400 } }],
});
```

A plugin can be:

- **A plugin object**, like `dateUtilsPlugin()` or one you wrote.
- **A name**, for plugins registered by name. `import 'arethesis'` registers the three built-ins as `'date-utils'`, `'async-validators'` and `'rich-text'`. `arethesis/core` registers none, so import the plugin and pass it instead.
- **Either one with options:** `{ plugin, options }`. The options go to the plugin's `install` hook.

`app.use()` returns the app, so calls chain. Registering a second plugin with the same name logs a warning and keeps the first, unless you pass `{ override: true }`:

```ts
app.use(myDatePlugin, undefined, { override: true });
```

With the lean core, import each plugin from its own entry:

```ts
import { getArethesis } from 'arethesis/core';
import { richTextPlugin } from 'arethesis/plugins/rich-text';

getArethesis().use(richTextPlugin());
```

## Writing a plugin

```ts
import type { ArethesisPlugin } from 'arethesis';

export const analytics: ArethesisPlugin<{ key: string }> = {
  name: 'analytics',
  version: '1.0.0',
  install(app, options) { tracker.start(options.key); },
  beforeInit(config) {
    return { ...config, http: { ...config.http, headers: { ...config.http?.headers, 'X-Trace': 'on' } } };
  },
  afterInit(app) { app.optimistic.on('rollback', e => tracker.send('rollback', e)); },
  mixins: {
    'track-clicks': (element: HTMLElement, options: { event?: string }) => {
      const onClick = () => tracker.send('click', options.event ?? element.id);
      element.addEventListener('click', onClick);
      return { name: 'track-clicks', element, options, destroy: () => element.removeEventListener('click', onClick) };
    },
  },
  validators: {
    notDisposable: { fn: v => !String(v ?? '').endsWith('@mailinator.com'), message: 'Use a permanent address' },
  },
  destroy() { tracker.stop(); },
};

app.use(analytics, { key: '…' });
// or: init({ plugins: [{ plugin: analytics, options: { key: '…' } }] })
```

```html
<button data-mixin="track-clicks" data-mixin-track-clicks-event="signup">Sign up</button>
```

Everything is optional except `name`. A plugin that only adds validators is three lines:

```ts
app.use({
  name: 'company-email',
  validators: { companyEmail: { fn: v => !v || String(v).endsWith('@example.org'), message: 'Use your company address' } },
});
```

### What happens when

When a plugin is registered (`app.use()`, or the start of `init()` for plugins listed there):

1. Its `mixins` are registered with the mixin registry, and its `validators` with `app.validation`. A name that's already taken is kept, with a warning, unless you registered with `override`.
2. `extendComponent(Component)` runs.
3. `install(app, options)` runs. If it returns a promise, `init()` waits for it before running any `beforeInit` hook.
4. If `init()` has already finished, `afterInit(app)` runs right away.

During `init()`:

1. The plugins in `config.plugins` are registered, in order.
2. Every `beforeInit(config, app)` hook runs, in registration order. Each gets the config the previous one returned. Return a new config, or nothing to keep it.
3. The app configures HTTP, auth, persistence and real-time from the final config.
4. Every `afterInit(app)` hook runs, in registration order, each awaited.

On `app.destroy()`, every plugin's `destroy(app)` hook runs. A plugin replaced with `override` gets its `destroy(app)` hook when it's replaced.

Mixins and validators are available as soon as `use()` returns, so a plugin added before `init()` can be used by the markup `init()` hydrates.

### Writing validators

Validator functions get `(value, params, context)` and return `true`, `false`, a message, or `{ valid, message }`, synchronously or as a promise. The `message` in a `ValidatorDefinition` is the default, with `{param}` placeholders filled from the rule's `params`. See [Binding: validation](binding.md#validation) for how rules use them.

```ts
validators: {
  multipleOf: {
    fn: (value, params) => value === '' || Number(value) % Number(params.step) === 0,
    message: 'Use a multiple of {step}',
  },
},
```

```ts
fields: { quantity: { validation: { rules: [{ type: 'multipleOf', params: { step: 6 } }] } } }
```

### Registering a plugin by name

`registerBuiltInPlugin(name, factory)` makes a plugin loadable by name, as the built-ins are. The factory runs each time the name is resolved, so every app gets a fresh plugin object.

```ts
import { registerBuiltInPlugin } from 'arethesis';

registerBuiltInPlugin('analytics', () => analytics);
await app.init({ plugins: [{ plugin: 'analytics', options: { key: '…' } }] });
```

An unknown name throws, listing the names that are registered.

## date-utils

Date input mixins and date validators. All dates are parsed in the user's timezone, so `'2026-03-02'` is March 2nd everywhere, not March 1st in the Americas. It uses [`parseDate`](utilities.md#dates-in-local-time).

### The `datepicker` mixin

Put it on an `<input>`, or on an element that contains one. The input becomes `type="date"`, with `min` and `max` set from the options.

```html
<input name="start" data-mixin="datepicker" data-mixin-datepicker-min="2026-01-01">
```

```ts
import { applyMixin } from 'arethesis';

applyMixin(input, 'datepicker', { min: new Date(), onChange: date => preview(date) });
input.addEventListener('datepicker:change', e => console.log(e.detail.date));
```

- **Event:** `datepicker:change`, on the input, with `{ date }` (a `Date` at local midnight, or `null` when cleared). It bubbles.
- **Instance:** `value()` returns the current date or `null`. `destroy()` puts the input's original `type` back.
- Without an `<input>` the mixin throws. Through `applyMixin` or `data-mixin`, that's logged and the mixin isn't applied.

### The `daterange` mixin

Two date inputs inside one element, each limiting the other: the end can't be before the start, and the start can't be after the end.

```html
<fieldset data-mixin="daterange">
  <label>From <input name="start"></label>
  <label>To <input name="end"></label>
</fieldset>
```

```ts
fieldset.addEventListener('daterange:change', e => {
  const { start, end } = e.detail;
  if (start && end) loadBookings(start, end);
});
```

- **Inputs:** found with `[data-start], [name="start"]` and `[data-end], [name="end"]`, or your own `startSelector` and `endSelector`. Both become `type="date"`. If either is missing, the mixin throws (logged, when applied through `applyMixin` or `data-mixin`).
- **Event:** `daterange:change` on the element, with `{ start, end }` (each a `Date` or `null`). It bubbles.
- **Instance:** `value()` returns `{ start, end }`.

### Date validators

Every one of them accepts an empty or unparseable value, so pair them with `required` when a date is needed.

| Validator | Params | Passes when | Default message |
| --- | --- | --- | --- |
| `futureDate` | `includeToday` (default `true`) | The date is today or later; with `includeToday: false`, after today | Choose a date in the future |
| `pastDate` | `includeToday` (default `true`) | The date is today or earlier; with `includeToday: false`, before today | Choose a date in the past |
| `dateRange` | `min`, `max` (each optional) | The day is within `min` and `max`, inclusive | Choose a date between {min} and {max} |
| `businessDay` | none | The date is Monday to Friday | Choose a weekday |
| `minAge` | `years` (default `18`) | The date is at least `years` years before today | You must be at least {years} years old |

```ts
fields: {
  birthday: { validation: { rules: [{ type: 'required' }, { type: 'minAge', params: { years: 16 } }] } },
  delivery: { validation: { rules: [{ type: 'futureDate', params: { includeToday: false } }, { type: 'businessDay' }] } },
}
```

## async-validators

Validators that ask the server. Requests are GET requests through `app.http`, so `baseUrl`, auth and interceptors apply. They aren't retried or deduplicated.

- **Debounced:** each field and validator waits `debounce` ms after the last change before asking.
- **Cancelled when superseded:** a newer value in the same field aborts the check in flight, and the old result is ignored. Fields with the same name in different forms are checked independently.
- **Fail open:** if a check can't complete (offline, a 5xx, a bad response), the value is accepted, so a flaky endpoint never blocks your form. With `failOpen: false`, it's rejected with a "Could not …" message instead.

```ts
await app.init({ plugins: [{ plugin: 'async-validators', options: { debounce: 400 } }] });
```

```ts
fields: {
  username: { validation: { rules: [
    { type: 'required' },
    { type: 'usernameAvailable', params: { endpoint: '/users/available' } },
  ] } },
  email: { validation: { rules: [
    { type: 'email' },
    { type: 'uniqueField', params: { endpoint: '/users/exists', field: 'email', excludeId: user.id } },
    { type: 'validEmailDomain', params: { blocked: ['mailinator.com'], checkMx: true } },
  ] } },
}
```

Every validator also takes a `debounce` param, which overrides the plugin option for that rule.

| Validator | Params | Request | Passes when | Default message |
| --- | --- | --- | --- | --- |
| `usernameAvailable` | `endpoint` (`'/check-username'`), `param` (`'username'`), `path` (`'available'`), `minLength` (`3`) | `GET endpoint?username=value` | The response's `path` is truthy. Values shorter than `minLength` pass without a request | That username is taken |
| `uniqueField` | `endpoint` and `field` (both required), `excludeId` | `GET endpoint?field=…&value=…&excludeId=…` | The response's `exists` is falsy. Empty values pass | This {field} is already in use |
| `validEmailDomain` | `allowed`, `blocked` (domain lists), `checkMx` (`false`), `mxEndpoint` (`'/check-mx'`) | With `checkMx`: `GET mxEndpoint?domain=…` | The domain is in `allowed` (if given), isn't in `blocked`, and with `checkMx` the response's `valid` is truthy | This email domain is not accepted |
| `remote` | `endpoint` (required), `param` (`'value'`), `validPath` (`'valid'`), `messagePath` (`'message'`) | `GET endpoint?value=…` | The response's `validPath` is truthy. Otherwise the message at `messagePath`, if it's a string, is shown | Invalid value |

`validEmailDomain` checks `allowed` and `blocked` without a request. A domain not in `allowed` gets "Use an address at …" with the allowed domains, and a failed MX check gets "This domain does not accept email". `uniqueField` without `endpoint` or `field` logs a warning and passes.

The plugin needs to be installed on an app, because the requests go through `app.http`.

## rich-text

A dependency-free rich-text editor. Put `data-mixin="rich-text"` on a `<div>`, which becomes the editable area, or on a `<textarea>`, which is hidden and kept in sync so forms submit the HTML.

```html
<form>
  <label for="bio">About you</label>
  <textarea id="bio" name="bio" data-mixin="rich-text"
    data-mixin-rich-text='{"toolbar":["bold","italic","link","bulletList"],"placeholder":"A few lines about yourself","label":"About you"}'></textarea>
</form>
```

```ts
import { applyMixin } from 'arethesis';

const editor = applyMixin(host, 'rich-text', { toolbar: ['bold', 'italic', 'h2', 'link', 'undo', 'redo'] });
editor?.setHTML(draft.html);                                          // a RichTextInstance, or null if it failed
host.addEventListener('rich-text:change', e => saveDraft(e.detail.html)); // e.detail is a RichTextChangeDetail
```

- **Always sanitized.** The initial content, pasted HTML and the output all go through [`sanitizeHtml`](utilities.md#sanitizing-html-and-urls) (with your `sanitize` options, if any). Link URLs go through `sanitizeUrl`, and an unsafe or empty one removes the link. Dropped files are ignored.
- **Toolbar:** a WAI-ARIA toolbar. Arrow keys, Home and End move between buttons, and buttons reflect the current formatting with `aria-pressed`. Block buttons (headings, quote, code) toggle back to a paragraph.
- **Keys:** Ctrl/Cmd+B, I, U and K (link), and Ctrl/Cmd+Shift+7 and 8 for numbered and bulleted lists. Each works only when its command is in the toolbar. Button tooltips show the keys for the platform (⌘B on a Mac, Ctrl+B elsewhere).
- **Links:** the link button opens a small inline form instead of `window.prompt`. Enter applies it, Escape closes it.
- **Events:** `rich-text:change` with `{ html, text }` on the element you applied the mixin to (the `<div>` or the `<textarea>`), whenever the sanitized HTML changes. It bubbles. With a `<textarea>`, the textarea also gets a bubbling `input` event, so forms and two-way binding see the change.
- **Binding:** bind a `<div>` editor with `inputType: 'rich-text'`, so the binder reads and writes sanitized HTML. A `<textarea>` binds like any other field. See [Binding](binding.md).
- **Styles:** `theme.css` styles `.rich-text` (the wrapper), `.rich-text__toolbar`, `.rich-text__button` (with `.rich-text__button--<command>` and the icon in `data-icon`), `.rich-text__link` (the link form) and `.rich-text__content` (the editable area, with `.is-empty` and `data-placeholder` while empty).

The editor uses `document.execCommand`, which is deprecated but still the only cross-browser way to edit with native undo. Its output is sanitized either way.

### Toolbar commands

| Command | Button | Does |
| --- | --- | --- |
| `bold` | Bold | Bold (Ctrl/Cmd+B) |
| `italic` | Italic | Italic (Ctrl/Cmd+I) |
| `underline` | Underline | Underline (Ctrl/Cmd+U) |
| `strike` | Strikethrough | Strikethrough |
| `h2` | Heading | `<h2>` block |
| `h3` | Subheading | `<h3>` block |
| `paragraph` | Paragraph | `<p>` block |
| `bulletList` | Bulleted list | Bulleted list (Ctrl/Cmd+Shift+8) |
| `orderedList` | Numbered list | Numbered list (Ctrl/Cmd+Shift+7) |
| `blockquote` | Quote | `<blockquote>` block |
| `code` | Code block | `<pre>` block |
| `link` | Link | Opens the link form (Ctrl/Cmd+K) |
| `clear` | Clear formatting | Removes inline formatting |
| `undo` | Undo | Undo |
| `redo` | Redo | Redo |

The default toolbar is `bold italic underline strike h2 h3 bulletList orderedList blockquote link clear`.

### Rich-text validators

They read the text of the HTML, so tags don't count toward the length.

| Validator | Params | Passes when | Default message |
| --- | --- | --- | --- |
| `richTextMinLength` | `min` (default `0`) | The trimmed text is empty or at least `min` characters | Write at least {min} characters |
| `richTextMaxLength` | `max` (default no limit) | The trimmed text is at most `max` characters | Keep it under {max} characters |
| `noEmptyParagraphs` | none | There is no empty `<p>` (only spaces, `&nbsp;` or `<br>`) | Remove empty paragraphs |

## API reference

### ArethesisPlugin

Exported from `arethesis` and `arethesis/core` (type only).

```ts
interface ArethesisPlugin<Options = undefined> {
  name: string;
  version?: string;
  mixins?: Record<string, MixinDefinition | MixinFunction>;
  validators?: Record<string, ValidatorDefinition | ValidatorFn>;
  install?(app: Arethesis, options: Options): void | Promise<void>;
  beforeInit?(config: ArethesisConfig, app: Arethesis): ArethesisConfig | void | Promise<ArethesisConfig | void>;
  afterInit?(app: Arethesis): void | Promise<void>;
  extendComponent?(base: typeof Component): void;
  destroy?(app: Arethesis): void;
}
```

| Field | Type | Description |
| --- | --- | --- |
| `name` | `string` | Required. Unique per app |
| `version` | `string` | For your own reference |
| `mixins` | `Record<string, MixinDefinition \| MixinFunction>` | Mixins to register by name. See [Mixins](mixins.md) |
| `validators` | `Record<string, ValidatorDefinition \| ValidatorFn>` | Validators to register by name. A bare function has no default message |
| `install` | `(app, options: Options) => void \| Promise<void>` | Runs when the plugin is registered, with its options (`undefined` if none were given). `init()` waits for a returned promise |
| `beforeInit` | `(config, app) => ArethesisConfig \| void \| Promise<…>` | Runs at the start of `init()`. Return an updated config, or nothing |
| `afterInit` | `(app) => void \| Promise<void>` | Runs at the end of `init()`, or right away for plugins added after it |
| `extendComponent` | `(base: typeof Component) => void` | Add behavior to every component, e.g. by patching `Component.prototype`. Runs on registration |
| `destroy` | `(app) => void` | Runs on `app.destroy()`, or when another plugin replaces this one with `override` |

### ValidatorDefinition

Exported from `arethesis` and `arethesis/core` (type only).

| Field | Type | Description |
| --- | --- | --- |
| `fn` | `ValidatorFn` | `(value, params, context) => boolean \| string \| { valid, message? }`, or a promise of one |
| `message` | `string` | Default message, with `{param}` placeholders |

### PluginRef

Exported from `arethesis` and `arethesis/core` (type only).

```ts
type PluginRef<O = PluginOptions> =
  | ArethesisPlugin<O>
  | string
  | { plugin: ArethesisPlugin<O> | string; options?: O };
```

A plugin object, the name of a plugin registered by name, or either with options. This is what `app.use()` and `init({ plugins })` accept. `O` is the plugin's options type.

### PluginOptions

Exported from `arethesis` and `arethesis/core` (type only).

```ts
type PluginOptions = object | undefined
```

What a plugin's options can be: an object whose shape the plugin defines, or `undefined` when it takes none. `PluginRef` and the `PluginManager` methods default to it, so a list of plugins with different options, like `init({ plugins })`, type-checks. Name the type when you know it: `ArethesisPlugin<{ key: string }>`.

### PluginRegistrationOptions

Exported from `arethesis` and `arethesis/core` (type only).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `override` | `boolean` | `false` | Replace a plugin with the same name, and any mixins and validators with the same names. The replaced plugin's `destroy` hook runs first |

### app.use

```ts
app.use<Options = undefined>(plugin: ArethesisPlugin<Options> | PluginRef, options?: Options, registration?: PluginRegistrationOptions): Arethesis
```

Registers a plugin and returns the app. `options` is used when `plugin` doesn't carry its own. When you pass a plugin object, `options` is checked against the type its `install` hook takes.

### registerBuiltInPlugin

Exported from `arethesis` and `arethesis/core`.

```ts
function registerBuiltInPlugin<O = PluginOptions>(name: string, factory: () => ArethesisPlugin<O>): void
```

Makes a plugin loadable by name. Registering a name again replaces its factory.

### PluginManager

Exported from `arethesis` and `arethesis/core`. Each app has one, as `app.plugins`. You rarely need it directly: `app.use()` and `init()` call it for you.

```ts
class PluginManager {
  constructor(app: Arethesis);
  resolve<O = PluginOptions>(ref: PluginRef<O>, options?: O): { plugin: ArethesisPlugin<O>; options: O | undefined };
  use<O = PluginOptions>(ref: PluginRef<O> | PluginRef, options?: O, registration?: PluginRegistrationOptions): void;
  beforeInit(config: ArethesisConfig): Promise<ArethesisConfig>;
  afterInit(): Promise<void>;
  settle(): Promise<void>;
  get<O = PluginOptions>(name: string): ArethesisPlugin<O> | undefined;
  has(name: string): boolean;
  names(): string[];
  destroy(): void;
}
```

| Method | Description |
| --- | --- |
| `resolve(ref, options?)` | Turns a reference into a plugin object and its options. `{ plugin, options }` options win over the `options` argument. Throws for an unknown name |
| `use(ref, options?, registration?)` | Registers a plugin, as described in [What happens when](#what-happens-when) |
| `beforeInit(config)` | Waits for pending `install` hooks, then runs every `beforeInit` hook in registration order, threading the config through. Returns the final config |
| `afterInit()` | Waits for pending hooks, then runs every `afterInit` hook in registration order. Plugins registered after this get theirs right away |
| `settle()` | Waits for pending async `install` and late `afterInit` hooks. Their errors are logged, not thrown |
| `get(name)` | The registered plugin with this name. Pass its options type as `O` if you know it; it isn't checked |
| `has(name)` | True if a plugin with this name is registered |
| `names()` | The registered names, in registration order |
| `destroy()` | Runs every plugin's `destroy` hook |

```ts
await app.plugins.settle();
if (!app.plugins.has('rich-text')) app.use('rich-text');
console.log(app.plugins.names()); // ['date-utils', 'rich-text']
```

### dateUtilsPlugin

Exported from `arethesis` and `arethesis/plugins/date-utils`. Registered by name as `'date-utils'` by `import 'arethesis'`.

```ts
function dateUtilsPlugin(): ArethesisPlugin
```

Creates the `date-utils` plugin: the `datepicker` and `daterange` mixins and the [date validators](#date-validators). It takes no plugin options; the mixins take theirs per element.

### DatePickerOptions

Exported from `arethesis` and `arethesis/plugins/date-utils` (type only). Options for the `datepicker` mixin.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `min` | `Date \| string` | none | Earliest date allowed. Sets the input's `min` |
| `max` | `Date \| string` | none | Latest date allowed. Sets the input's `max` |
| `onChange` | `(date: Date \| null) => void` | none | Called on every change, before the event |

| Event | Detail | Target |
| --- | --- | --- |
| `datepicker:change` | `DatePickerChangeDetail`: `{ date: Date \| null }` | The input |

### DatePickerInstance

Exported from `arethesis` and `arethesis/plugins/date-utils` (type only). What `applyMixin(input, 'datepicker')` returns.

```ts
interface DatePickerInstance extends MixinInstance<DatePickerOptions> {
  value(): Date | null;
}
```

`value()` returns the current date (local midnight), or `null`.

### DateRangeOptions

Exported from `arethesis` and `arethesis/plugins/date-utils` (type only). Options for the `daterange` mixin.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `startSelector` | `string` | `'[data-start], [name="start"]'` | Selector for the start input, inside the element |
| `endSelector` | `string` | `'[data-end], [name="end"]'` | Selector for the end input, inside the element |
| `onChange` | `(range: DateRangeValue) => void` | none | Called when either input changes, before the event |

| Event | Detail | Target |
| --- | --- | --- |
| `daterange:change` | `DateRangeValue` | The element |

### DateRangeInstance

Exported from `arethesis` and `arethesis/plugins/date-utils` (type only). What `applyMixin(element, 'daterange')` returns.

```ts
interface DateRangeInstance extends MixinInstance<DateRangeOptions> {
  value(): DateRangeValue;
}
```

### DateRangeValue

Exported from `arethesis` and `arethesis/plugins/date-utils` (type only).

```ts
interface DateRangeValue {
  start: Date | null;
  end: Date | null;
}
```

Each end of the range as a local-midnight `Date`, or `null` when its input is empty.

### asyncValidatorsPlugin

Exported from `arethesis` and `arethesis/plugins/async-validators`. Registered by name as `'async-validators'` by `import 'arethesis'`.

```ts
function asyncValidatorsPlugin(): ArethesisPlugin<AsyncValidatorsOptions>
```

Creates the `async-validators` plugin, with the [server validators](#async-validators).

### AsyncValidatorsOptions

Exported from `arethesis` and `arethesis/plugins/async-validators` (type only). Pass them as the plugin's options.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `debounce` | `number` | `300` | Milliseconds to wait after the last change before asking the server. A rule's `debounce` param overrides it |
| `failOpen` | `boolean` | `true` | Accept the value when the check can't be completed. With `false`, show a "Could not …" message |

### richTextPlugin

Exported from `arethesis` and `arethesis/plugins/rich-text`. Registered by name as `'rich-text'` by `import 'arethesis'`.

```ts
function richTextPlugin(): ArethesisPlugin
```

The plugin adds `'rich-text'` to `BuiltInMixins` and `rich-text:change` to the DOM's event maps, so `applyMixin(host, 'rich-text', options)` returns a `RichTextInstance` and `addEventListener('rich-text:change', e => e.detail.html)` is typed. The date-utils plugin does the same for its mixins and events. See [Mixins](mixins.md).

Creates the `rich-text` plugin: the `rich-text` mixin and the [rich-text validators](#rich-text-validators).

### richTextMixin

Exported from `arethesis` and `arethesis/plugins/rich-text`.

```ts
function richTextMixin(host: HTMLElement, options?: RichTextOptions): RichTextInstance
```

The editor itself, to call directly without registering the plugin. `applyMixin(host, 'rich-text', options)` does the same once the plugin is registered, tracks the instance so `removeMixin` works, and returns `null` (with the error logged) if it fails.

| Instance member | Type | Description |
| --- | --- | --- |
| `editor` | `HTMLElement` | The editable element: the host `<div>`, or the one created for a `<textarea>` |
| `getHTML()` | `() => string` | The sanitized HTML |
| `getText()` | `() => string` | The plain text |
| `setHTML(html)` | `(html: string) => void` | Replace the content (sanitized) and fire `rich-text:change` |
| `command(name)` | `(name: RichTextCommand) => void` | Run a command, as if its button were pressed |
| `destroy()` | `() => void` | Remove the toolbar and listeners, and put the host back, with the attributes it had before (`aria-label`, `data-placeholder`, `id`) |

| Event | Detail | Target |
| --- | --- | --- |
| `rich-text:change` | `RichTextChangeDetail`: `{ html: string; text: string }` | The host: the `<div>` or `<textarea>` |
| `input` | none | The `<textarea>`, when the host is one |

### RichTextInstance

Exported from `arethesis` and `arethesis/plugins/rich-text` (type only).

```ts
interface RichTextInstance extends MixinInstance<RichTextOptions> {
  editor: HTMLElement;
  getHTML(): string;
  getText(): string;
  setHTML(html: string): void;
  command(name: RichTextCommand): void;
}
```

The members are described under [richTextMixin](#richtextmixin).

### RichTextChangeDetail

Exported from `arethesis` and `arethesis/plugins/rich-text` (type only).

```ts
interface RichTextChangeDetail {
  html: string;
  text: string;
}
```

The sanitized HTML and its plain text.

### RichTextOptions

Exported from `arethesis` and `arethesis/plugins/rich-text` (type only).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `toolbar` | `RichTextCommand[]` | `bold italic underline strike h2 h3 bulletList orderedList blockquote link clear` | The toolbar buttons, in order. Keyboard shortcuts only work for commands in it |
| `placeholder` | `string` | none | Shown while the editor is empty |
| `label` | `string` | none | Accessible name for the editor (`aria-label`) |
| `sanitize` | `SanitizeOptions` | the `sanitizeHtml` defaults | What the sanitizer keeps. See [SanitizeOptions](utilities.md#sanitizeoptions) |

### RichTextCommand

Exported from `arethesis` and `arethesis/plugins/rich-text` (type only).

```ts
type RichTextCommand =
  | 'bold' | 'italic' | 'underline' | 'strike' | 'h2' | 'h3' | 'paragraph'
  | 'bulletList' | 'orderedList' | 'blockquote' | 'code' | 'link' | 'clear' | 'undo' | 'redo';
```

See [Toolbar commands](#toolbar-commands).
