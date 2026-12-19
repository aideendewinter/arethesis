# Utilities

Small helpers the framework uses internally, exported so your own code can use them too: sanitizing HTML and URLs, polling, text diffs, storage that never throws, fuzzy search, windowed lists, local-time dates, safe object paths, a typed event emitter, and the value types the whole API is typed with. Everything here is exported from `arethesis/core` and from the root `arethesis` entry, and none of it has side effects until you call it.

For the `html` template tag, saved settings, highlights, text ranges and keyboard shortcuts, see [Text, settings and keyboard](text-and-input.md).

## Sanitizing HTML and URLs

```ts
import { sanitizeHtml, htmlToText, sanitizeUrl } from 'arethesis';

comment.innerHTML = sanitizeHtml(post.body);
preview.textContent = htmlToText(post.body).slice(0, 140);
link.href = sanitizeUrl(profile.website) || '#';
```

`sanitizeHtml` parses the HTML into an inert document, where scripts don't run and images don't load, and keeps only what's on an allowlist:

- **Tags kept:** `a abbr b blockquote br code del div em figcaption figure h1`–`h6 hr i img ins kbd li mark ol p pre s small span strong sub sup table tbody td tfoot th thead tr u ul`.
- **Tags removed with their content:** `script style iframe object embed template noscript svg math form input button textarea select link meta base frame frameset`.
- **Other tags** are unwrapped: the tag goes, its (cleaned) content stays.
- **Attributes kept:** `class`, `title`, `lang` and `dir` on any tag; `href`, `target` and `rel` on `a`; `src`, `alt`, `width` and `height` on `img`; `colspan` and `rowspan` on `td` and `th`, plus `scope` on `th`; `start` on `ol`. Every `on…` attribute is removed, even if you allow it.
- **URLs:** `href` and `src` go through `sanitizeUrl`. An unsafe one is removed.
- **Links** with `target="_blank"` get `rel="noopener noreferrer"`. Comments are removed.

Pass your own lists to allow more or less. Without a `preset`, each list replaces its default rather than adding to it:

```ts
sanitizeHtml(html, {
  allowedTags: ['p', 'br', 'strong', 'em', 'a'],
  allowedAttributes: { a: ['href'] },
});
```

To add to the defaults, start from a preset (`preset: 'default'` is the list above), or spread the exported lists, `DEFAULT_TAGS` and `DEFAULT_ATTRIBUTES`.

### Posts and comments

`preset: 'ugc'` is for what members write. It's the defaults, plus `<details>` and `<summary>`, without images, and every link gets `rel="nofollow ugc noopener"` whatever it had before. Lists you pass are added to it, and a tag named in `allowedAttributes` is allowed too:

```ts
post.innerHTML = sanitizeHtml(body, {
  preset: 'ugc',
  allowedAttributes: { '*': ['data-*'], img: ['src', 'alt', 'loading'] },
  urlPolicy: { image: url => url.origin === location.origin },
});
```

- **`data-*`** allows every `data-` attribute except those that make Arethesis do something (`data-mixin…`, `data-bind`, `data-source`, `data-list`, `data-filters`, `data-endpoint`, `data-hydrate`, `data-rules` and `data-rich-text`). Otherwise a post could apply mixins to your page. `aria-*` works too.
- **`urlPolicy`** limits where links and images point, after `sanitizeUrl` has passed them. Give it a function of the `URL`, or a list of origins and schemes: `['https://cdn.example', 'data:']`. Relative URLs are resolved first, so `//evil.example/x.png` counts as its own origin.
- **`linkRel`** sets another `rel`. Links with `target="_blank"` always get `noopener noreferrer` as well.

`sanitizeUrl(value, kind)` returns the URL if it's safe for its use, or `''`:

| Kind | Allowed |
| --- | --- |
| `'link'` (default) | `http:`, `https:`, `mailto:`, `tel:`, and relative URLs (paths, queries, fragments, `//host/…`) |
| `'image'` | `http:`, `https:`, `blob:`, raster `data:image/*` (png, gif, jpeg, webp, avif), and relative URLs |

Everything else is rejected: `javascript:`, `vbscript:`, `data:text/html`, SVG data URLs, and obfuscated forms with spaces or control characters in the scheme. The returned URL is the trimmed input, unchanged.

The data binder and the `html` template tag already use these, so you only need them for your own DOM code. See [Security](security.md).

## Polling

`poll()` refreshes something regularly, when there's no push channel for it:

```ts
import { poll } from 'arethesis';

const notifications = poll(
  signal => app.fetch<{ count: number }>('notificationCount', {}, { signal }),
  { every: 60_000 },
);
const stop = notifications.subscribe(({ count }) => updateBell(count));
```

- It starts with the first subscriber, and stops when the last one leaves.
- It pauses while the page is hidden, and refreshes as soon as it's shown again.
- After an error the wait doubles each time, up to 15 minutes, with a random part so that clients don't all return at once. A success goes back to `every`. Pass `subscribe()` a second function to hear about errors.
- Polls never overlap: the next one is timed from the end of the last.

To stop when the session ends, abort its `signal`:

```ts
const session = new AbortController();
app.auth?.on('logout', () => session.abort());
app.auth?.on('expired', () => session.abort());
poll(fetchCount, { every: 60_000, signal: session.signal }).subscribe(updateBell);
```

## Comparing texts

`diffText()` finds what was added and removed between two texts, by word, line or character. [`<a-diff>`](kit/diff.md) shows the result; use the function for a view of your own.

```ts
import { diffText } from 'arethesis';

diffText('The quick fox', 'The slow fox');
// [{ type: 'equal', text: 'The ' }, { type: 'delete', text: 'quick' }, { type: 'insert', text: 'slow' }, { type: 'equal', text: ' fox' }]
```

## Storage that never throws

Private windows, blocked cookies and full quotas make `localStorage` throw, sometimes on first access. `safeStorage()` catches that and keeps values in memory instead, so they last for the page.

```ts
import { safeStorage, watchStorage } from 'arethesis';

const store = safeStorage();             // 'local' by default
store.set('draft', text);                // false if it only went to memory
const draft = store.get('draft') ?? '';
store.set('draft', null);                // same as remove('draft')
if (!store.persistent) showNotice('Drafts won’t be saved in this window.');

const stop = watchStorage('draft', value => (editor.value = value ?? ''));
```

- `safeStorage('local')` and `safeStorage('session')` return one shared instance each, so values that fell back to memory are seen by every caller on the page. Passing a `Storage` object creates a new wrapper.
- A value saved to memory (because a write failed) is read from memory until it's written successfully or removed.
- `watchStorage` uses the `storage` event, which only fires for changes made in other tabs. The listener gets `null` when the key was removed or the storage was cleared.

For typed settings with defaults, versions and listeners, use [`definePrefs`](text-and-input.md#saved-settings-defineprefs), which is built on these.

## Fuzzy search

```ts
import { fuzzyFilter, highlightMatch } from 'arethesis';

const results = fuzzyFilter(query, people, p => [p.name, p.email, ...p.tags]);
list.replaceChildren(...results.slice(0, 20).map(({ item, match, field }) => {
  const li = document.createElement('li');
  li.append(...(field === 0 ? highlightMatch(item.name, match.indices) : [item.name]));
  return li;
}));
```

- The query's characters must appear in the text in order. Case and accents are ignored, so "cafe" finds "Café".
- A plain substring scores best. After that, matches score higher at word starts (after a space, `-`, `_`, `/`, `.`, `:`, `,`, a bracket, or a lowercase-to-uppercase change), in runs of consecutive characters, and near the start. Shorter texts win ties.
- Spaces in the query are skipped, unless the whole query is a substring.
- An empty query matches everything with a score of 0.
- `fuzzyFilter` takes one text or several per item. A match in a later text (keywords) counts for less than one in the first (the title). It returns the matches only, best first.
- `highlightMatch` returns text nodes and `<mark>` elements, built with DOM APIs, so it's safe for any text.

## Windowed lists

`computeWindow` is the math behind a component's `virtualize: 'window'` lists (see [Components](components.md)): which items of a long list of equal-height rows need to be in the DOM for what's on screen. Use it directly when you build a windowed list of your own.

```ts
import { computeWindow } from 'arethesis';

function render() {
  const { start, end } = computeWindow({
    listTop: list.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
    viewport: scroller.clientHeight,
    itemSize: 32,
    count: rows.length,
    overscan: 6,
  });
  spacerTop.style.height = `${start * 32}px`;
  spacerBottom.style.height = `${(rows.length - end) * 32}px`;
  body.replaceChildren(...rows.slice(start, end).map(renderRow));
}
scroller.addEventListener('scroll', () => requestAnimationFrame(render), { passive: true });
```

## Dates in local time

`new Date('2026-03-04')` parses as UTC midnight, which is the previous day in the Americas. These helpers treat date-only strings as local dates instead, so `'2026-03-04'` is March 4th everywhere.

```ts
import { parseDate, formatDatePattern, toDateInputValue, toDateTimeInputValue } from 'arethesis';

const due = parseDate(task.due);                       // '2026-03-04' → local midnight
input.value = due ? toDateInputValue(due) : '';        // for <input type="date">
label.textContent = due ? formatDatePattern(due, 'D/M/YYYY [at] h:mm A') : '';
```

`formatDatePattern` replaces every occurrence of a token, even inside words, so put literal text in `[brackets]`: `'[Due] MMM'` won't do what you expect, but `'[Due on] DD.MM.'` will.

| Token | Gives | Example |
| --- | --- | --- |
| `YYYY` | Four-digit year | 2026 |
| `YY` | Two-digit year | 26 |
| `MM` | Month, zero-padded | 03 |
| `M` | Month | 3 |
| `DD` | Day of the month, zero-padded | 04 |
| `D` | Day of the month | 4 |
| `HH` | Hour (0–23), zero-padded | 09 |
| `H` | Hour (0–23) | 9 |
| `hh` | Hour (1–12), zero-padded | 09 |
| `h` | Hour (1–12) | 9 |
| `mm` | Minutes, zero-padded | 05 |
| `ss` | Seconds, zero-padded | 07 |
| `A` | AM or PM | AM |

For month and weekday names, use `toLocaleDateString` or the binder's `date` display type with `intl` options. See [Binding](binding.md).

## Object paths

Dotted-path helpers that refuse to go through `__proto__`, `constructor` or `prototype`, so data from a server can never reach `Object.prototype`. Response mapping and store merges use them.

```ts
import { getPath, setPath, deepMerge, deepEqual } from 'arethesis';

getPath(response, 'data.items.0.name');        // undefined if any step is missing
setPath(patch, 'address.city', 'Lyon');        // creates { address: {} } as needed
const config = deepMerge(defaults, overrides); // a new object; defaults is untouched
if (!deepEqual(before, after)) save(after);
```

## Events: `Emitter`

A small typed event emitter. The app, the auth manager, optimistic updates and collaboration sessions all extend it, so `app.on('ready', …)` is this class.

```ts
import { Emitter } from 'arethesis';

type PlayerEvents = { play: { at: number }; pause: { at: number }; ended: void };

class Player extends Emitter<PlayerEvents> {
  play() {
    this.emit('play', { at: this.audio.currentTime });
  }
}

const player = new Player();
const stop = player.on('play', ({ at }) => console.log('playing from', at));
player.once('ended', () => showReplay());
stop();
```

A listener that throws is logged with `console.error`, and the others still run.

## Value types

Values that pass through the framework without a type you've named are typed with these. They come from `src/utils/values.ts` and are exported from `arethesis/core` and `arethesis`.

| Type | What it is | Where the API uses it |
| --- | --- | --- |
| `JsonPrimitive` | `string \| number \| boolean \| null` | The leaves of `JsonValue` |
| `JsonValue` | Anything JSON can represent | What goes over the wire and into storage: response bodies, [saved settings](text-and-input.md#saved-settings-defineprefs), plugin requests |
| `JsonObject` | A JSON object: `{ [key: string]: JsonValue }` | Request and response objects, stored settings, `migrate` in `definePrefs` |
| `DataValue` | `JsonValue`, plus `undefined`, `Date` and `Blob` (so files) | What the store holds and forms bind: a missing field, a date from a `transform` or a date input, a file from a file input |
| `DataRecord` | An object of `DataValue`s: `{ [key: string]: DataValue }` | An object in the store, or a form's data |

Every generic in the API defaults to one of these. Data you haven't described still has a type you can narrow, and data you have described keeps its own type:

```ts
import { getPath, type DataValue } from 'arethesis';

type Person = { id: number; name: string; email: string; joined: Date };

const person = app.store.get<Person>('Person', 42)?.data;  // Person | undefined
const raw = app.store.get('Person', 42)?.data;             // DataRecord | undefined
const city = getPath<string>(response, 'address.city'); // string | undefined
const anything = getPath(response, 'meta');       // DataValue | undefined

function show(value: DataValue): string {
  if (value instanceof Date) return value.toLocaleDateString();
  return value === null || value === undefined ? '' : String(value);
}
```

A type argument like `getPath<string>` or `store.get<Person>` tells TypeScript what you expect. It isn't checked at run time, so for data from a server, check the parts you rely on.

**Interfaces and index signatures.** A TypeScript `interface` doesn't get an implicit index signature, so a value typed with an interface may not be assignable where a `DataRecord` (or `JsonObject`) is expected. A `type` alias with the same fields is:

```ts
interface PersonI { id: number; name: string }
type PersonT = { id: number; name: string };

const a: DataRecord = {} as PersonT; // fine
const b: DataRecord = {} as PersonI; // error: index signature is missing in type 'PersonI'
```

The APIs that take your data accept interfaces anyway: request bodies, `login()` credentials, store writes, optimistic updates, binding and the kit's configs are generic or take any `object`, so `store.upsert<Person>(…)`, `app.request({ body: person })` and `DataTableConfig<Person>` all work with `interface Person`. You only meet the difference when you assign or cast between your interface and `DataRecord` yourself: pass a type argument instead (`store.get<Person>(…)`), or declare the shape with `type`.

## API reference

All of these are exported from `arethesis` and `arethesis/core`.

### sanitizeHtml

```ts
function sanitizeHtml(html: unknown, options?: SanitizeOptions): string
```

Returns sanitized HTML. `null` and `undefined` give `''`; anything else is converted with `String()`.

### SanitizeOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `preset` | `'default' \| 'ugc'` | none | Start from a named policy, and add `allowedTags` and `allowedAttributes` to it. See [Posts and comments](#posts-and-comments) |
| `allowedTags` | `Iterable<string>` | `DEFAULT_TAGS`, [above](#sanitizing-html-and-urls) | Allowed tag names, lower case. Others are unwrapped |
| `allowedAttributes` | `Record<string, readonly string[]>` | `DEFAULT_ATTRIBUTES` | Allowed attributes per tag. `'*'` applies to every tag, and a name ending in `-*` allows a family. `on…` attributes are always removed |
| `linkRel` | `string` | none, or `'nofollow ugc noopener'` with `'ugc'` | The `rel` every link gets, replacing its own |
| `urlPolicy` | `{ link?: UrlPolicy; image?: UrlPolicy }` | none | Where `href` and `cite` (`link`), and `src`, `poster` and `background` (`image`) may point. With an `image` policy, `srcset` is always removed |

Tags in the removed-with-content list are removed even if you allow them.

`SanitizePreset` is the type of `preset`, and `UrlPolicy` is `((url: URL) => boolean) | readonly string[]`.

### DEFAULT_TAGS, DEFAULT_ATTRIBUTES

```ts
const DEFAULT_TAGS: readonly string[];
const DEFAULT_ATTRIBUTES: Readonly<Record<string, readonly string[]>>;
```

What `sanitizeHtml` keeps by default. Both are frozen: spread them into lists of your own.

### htmlToText

```ts
function htmlToText(html: unknown): string
```

The plain text of an HTML string (its `textContent`), parsed inertly. `null` and `undefined` give `''`.

### sanitizeUrl

```ts
function sanitizeUrl(value: unknown, kind?: 'link' | 'image'): string
```

The trimmed URL if it's safe for `kind` (default `'link'`), or `''`. See the table [above](#sanitizing-html-and-urls).

### poll

```ts
function poll<T>(fetcher: (signal: AbortSignal) => T | Promise<T>, options: PollOptions): Poller<T>
```

Call `fetcher` regularly. Its signal aborts when polling stops. See [Polling](#polling).

### PollOptions

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `every` | `number` | (required) | Time between polls, in ms |
| `pauseWhenHidden` | `boolean` | `true` | Don't poll while the page is hidden |
| `refreshOnVisible` | `boolean` | `true` | Poll at once when the page is shown again |
| `backoff` | `{ base?: number; max?: number; jitter?: number }` | `{ base: every, max: 900_000, jitter: 0.3 }` | Delays after errors, in ms, and their random share. `max` is at least `base` by default |
| `signal` | `AbortSignal` | none | Stop for good when it aborts |

### Poller

| Member | Description |
| --- | --- |
| `subscribe(onValue, onError?)` | Get every value, and the latest one right away if there is one. Returns a function that unsubscribes |
| `refresh()` | Poll now. Does nothing while a poll is running or nobody is subscribed |
| `stop()` | Stop, abort a running poll and drop every subscriber |
| `value` | The latest value, or `undefined` |

### diffText

```ts
function diffText(before: string, after: string, options?: DiffOptions): DiffPart[]
```

What changed between two texts, in order. Joining the `equal` and `delete` parts gives `before`; `equal` and `insert` give `after`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `granularity` | `DiffGranularity` | `'word'` | `'word'`, `'line'` or `'character'` |
| `locale` | `string` | the runtime's | For word boundaries |

### DiffPart

```ts
interface DiffPart {
  type: 'equal' | 'insert' | 'delete';
  text: string;
}
```

### safeStorage

```ts
function safeStorage(kind?: StorageKind | Storage): SafeStorage
```

Web Storage with a memory fallback. `kind` defaults to `'local'`. `'local'` and `'session'` each return one shared instance per page.

### SafeStorage

| Member | Signature | Description |
| --- | --- | --- |
| `get` | `get(key: string): string \| null` | The stored value, or `null` |
| `set` | `set(key: string, value: string \| null): boolean` | Store a value; `null` removes it. Returns false if it only went to memory |
| `remove` | `remove(key: string): void` | Remove a value from storage and memory |
| `persistent` | `readonly boolean` | False when the real storage is unavailable and values live in memory |

### StorageKind

```ts
type StorageKind = 'local' | 'session'
```

### watchStorage

```ts
function watchStorage(key: string, listener: (value: string | null) => void, kind?: StorageKind | Storage): () => void
```

Calls `listener` when another tab changes `key` in the given storage (default `'local'`). The value is `null` when the key was removed or the storage cleared. Returns a function that stops listening. Does nothing outside a browser.

### fuzzyMatch

```ts
function fuzzyMatch(query: string, text: string): FuzzyMatch | null
```

Matches `query` against `text`, ignoring case and accents. Returns null if the query's characters don't all appear in order.

### FuzzyMatch

| Field | Type | Description |
| --- | --- | --- |
| `score` | `number` | Higher is better. Only meaningful compared with other scores |
| `indices` | `number[]` | Positions of the matched characters in the text, for highlighting |

### fuzzyFilter

```ts
function fuzzyFilter<T>(query: string, items: T[], text: (item: T) => string | string[]): Array<{ item: T; match: FuzzyMatch; field: number }>
```

Matches every item and returns those that match, best first.

| Param | Type | Description |
| --- | --- | --- |
| `query` | `string` | What the user typed |
| `items` | `T[]` | The items to search |
| `text` | `(item: T) => string \| string[]` | The text to match for an item. With several, the first counts most |

Each result has the `item`, its best `match`, and `field`, the index of the text that matched.

### highlightMatch

```ts
function highlightMatch(text: string, indices?: number[]): Node[]
```

`text` as text nodes, with the characters at `indices` wrapped in `<mark>` elements (consecutive ones share a `<mark>`). Without indices, a single text node.

### computeWindow

```ts
function computeWindow(input: WindowInput): WindowRange
```

The range of items to render for the visible area. Returns `{ start: 0, end: 0 }` for an empty list.

### WindowInput

| Field | Type | Description |
| --- | --- | --- |
| `listTop` | `number` | Top of the list relative to the top of the visible area, in px. Negative once scrolled past |
| `viewport` | `number` | Height of the visible area, in px |
| `itemSize` | `number` | Height of one item, in px (at least 1 is used) |
| `count` | `number` | Number of items in the list |
| `overscan` | `number` | Extra items to render above and below what's visible |

### WindowRange

| Field | Type | Description |
| --- | --- | --- |
| `start` | `number` | First item to render (inclusive) |
| `end` | `number` | The item after the last one to render (exclusive) |

### parseDate

```ts
function parseDate(value: unknown): Date | null
```

Turns a `Date`, a timestamp in milliseconds, or a string into a `Date`. `YYYY-MM-DD` strings are local midnight; other strings go to `new Date()`. Returns null for `null`, `undefined`, `''` and anything invalid. A valid `Date` is returned as it is, not copied.

### formatDatePattern

```ts
function formatDatePattern(date: Date, pattern: string): string
```

Formats a date in local time with the tokens [above](#dates-in-local-time). Text in `[brackets]` is kept as it is, without the brackets.

### toDateInputValue

```ts
function toDateInputValue(date: Date): string
```

`YYYY-MM-DD` in local time, for `<input type="date">`.

### toDateTimeInputValue

```ts
function toDateTimeInputValue(date: Date): string
```

`YYYY-MM-DDTHH:mm` in local time, for `<input type="datetime-local">`.

### getPath

```ts
function getPath<T = DataValue>(obj: unknown, path: string | undefined): T | undefined
```

`obj` can be any value. `T` is the type you expect at the path. It isn't checked at run time, so narrow the result if the data comes from outside your code. Reads a dotted path (`'a.b.0.c'`). Array indexes are path segments. An empty or undefined path returns `obj` itself. Returns undefined if a step is missing, isn't an own property, or is `__proto__`, `constructor` or `prototype`.

### setPath

```ts
function setPath<V = DataValue>(obj: object, path: string, value: V): boolean
```

Writes a dotted path in place, creating plain objects for missing (or non-object) steps. Returns false, and writes nothing, if the path contains a forbidden segment.

### deepMerge

```ts
function deepMerge<T, S = Partial<T>>(target: T, source: S): T
```

Recursively merges `source` into a copy of `target`. Plain objects merge; arrays and other values replace. Forbidden keys are skipped. An undefined `source` returns `target` unchanged. Otherwise, if either argument isn't a plain object, the result is `source`.

### deepEqual

```ts
function deepEqual(a: unknown, b: unknown): boolean
```

Structural equality for JSON-like values: primitives (with `Object.is`), arrays, plain objects (same own keys, equal values), and `Date`s by time. Other objects, like `Map`, `Set`, `File` and class instances, are only equal to themselves.

### Emitter

```ts
type Listener<T> = (payload: T) => void;

class Emitter<Events extends object> {
  on<K extends keyof Events & string>(event: K, listener: Listener<Events[K]>): () => void;
  once<K extends keyof Events & string>(event: K, listener: Listener<Events[K]>): () => void;
  off<K extends keyof Events & string>(event: K, listener: Listener<Events[K]>): void;
  emit<K extends keyof Events & string>(event: K, payload: Events[K]): void;
  clear(): void;
}
```

`Events` maps each event name to its payload type. It can be an `interface` or a `type`, and it needs no index signature. Only the names it lists compile, so a misspelt event name is a type error. Use `void` for an event without a payload. `Emitter` and `Listener` are exported from `arethesis` and `arethesis/core`.

| Method | Description |
| --- | --- |
| `on` | Add a listener. Returns a function that removes it |
| `once` | Add a listener for one emission. Returns a function that removes it; `off` with the same listener works too |
| `off` | Remove a listener added with `on` or `once` |
| `emit` | Call every listener of `event` with `payload`, in the order they were added. Listeners added during the call wait for the next one |
| `clear` | Remove every listener of every event |

### JsonPrimitive

```ts
type JsonPrimitive = string | number | boolean | null
```

A JSON primitive.

### JsonValue

```ts
type JsonValue = JsonPrimitive | JsonValue[] | JsonObject
```

Any value JSON can represent.

### JsonObject

```ts
interface JsonObject {
  [key: string]: JsonValue;
}
```

A JSON object.

### DataValue

```ts
type DataValue = JsonPrimitive | undefined | Date | Blob | DataValue[] | DataRecord
```

A value in the store or a form: anything JSON can hold, plus `undefined` (a missing field), dates and files.

### DataRecord

```ts
interface DataRecord {
  [key: string]: DataValue;
}
```

An object in the store, or a form's data: field names to values.
