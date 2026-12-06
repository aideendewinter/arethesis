# Command palette

`<a-command-palette>` is a keyboard-first launcher. Ctrl/Cmd+K opens it anywhere on the page, and it searches your commands and your data with fuzzy matching.

```ts
import 'arethesis/components/command-palette';
```

## Adding commands

Put one palette in the page, then add sources of commands to it. A source is a group with a heading.

```html
<a-command-palette placeholder="Search or run a command…"></a-command-palette>
```

```ts
import type { CommandPalette } from 'arethesis/components/command-palette';
import { setTheme } from 'arethesis/components/theme';

const palette = document.querySelector<CommandPalette>('a-command-palette')!;

palette.addSource({
  id: 'actions',
  label: 'Actions',
  commands: () => [
    { id: 'theme-dark', title: 'Use the dark theme', keywords: ['night'], shortcut: 'Ctrl+Shift+L', run: () => setTheme('dark') },
    { id: 'theme-light', title: 'Use the light theme', keywords: ['day'], run: () => setTheme('light') },
    { id: 'new-card', title: 'New card', icon: '+', run: () => board.createCard('todo', {}) },
  ],
});
```

`commands()` is called each time the list is drawn, so it can return different commands as your app's state changes. A command's `run` is called after the palette closes, so it can move focus or open a dialog.

## Searching your data

`storeSource()` makes a source that searches objects of one type that are already in the store:

```ts
import { storeSource } from 'arethesis/components';

palette.addSource(storeSource<Person>({
  type: 'Person',
  label: 'People',
  title: p => p.name,
  subtitle: p => p.email,
  icon: '@',
  run: (p, id) => location.assign(`/people/${id}`),
}));
```

For anything else, such as a server-side search, give the source a `search` function. It can be async. Every source's search runs at once, and only the results for the latest query are shown. If a search throws or rejects, that source shows nothing for the query, the others still show, and `palette:error` fires:

```ts
palette.addSource({
  id: 'docs',
  label: 'Docs',
  order: 10,
  search: async query => {
    const pages: Array<{ slug: string; title: string }> = await (await fetch(`/search?q=${encodeURIComponent(query)}`)).json();
    return pages.map(page => ({ id: `doc:${page.slug}`, title: page.title, run: () => location.assign(`/docs/${page.slug}`) }));
  },
});
```

A source can have both `commands` and `search`. Sources are shown in `order` (lower first, default 0), and each shows at most `limit` results (default 8; 6 for `storeSource`).

## What's listed

- **With no query:** up to five recent commands under "Recent", then each source's `commands()` (up to its `limit`). Search-only sources show nothing until you type.
- **With a query:** each source's `commands()` filtered by fuzzy matching, followed by its `search()` results. Matching ignores case and accents, prefers word starts and runs of letters, and highlights the letters that matched in the title. Keywords and subtitles count for less than titles.

Recent commands are remembered in localStorage (under `ar-palette-recent`, the last eight) when it's available, and for the page otherwise. Only commands that a source's `commands()` still returns can show as recent.

The fuzzy matcher is exported as `fuzzyMatch` and `fuzzyFilter` from `arethesis`, for your own search UIs. See [Utilities](../utilities.md).

## Opening it from code

```ts
document.querySelector('#search-button')!.addEventListener('click', () => palette.open());
palette.open('theme'); // with a query
palette.on('palette:run', ({ command }) => analytics.track('command', command.id));
```

`hotkey` changes the shortcut's letter (`hotkey="p"` for Ctrl/Cmd+P), and `hotkey=""` turns the shortcut off. The shortcut toggles the palette, and is ignored with Alt or Shift held.

## Keyboard

| Key | Action |
| --- | --- |
| Ctrl/Cmd+K | Open or close (or the letter in `hotkey`) |
| Down / Up | Next / previous result, wrapping |
| Page Down / Page Up | Move five results |
| Enter | Run the active result |
| Escape | Clear the query; with an empty query, close |

## Accessibility

- The palette is a modal `<dialog>` labelled "Command palette". Focus moves to the search field when it opens, the page behind is inert, and focus goes back where it was when it closes. A click on the backdrop closes it.
- The search field is a `role="combobox"` labelled "Search commands", pointing at the active result with `aria-activedescendant`. Focus stays in the field while you move.
- Results are a `role="listbox"` of `role="option"` items in `role="group"`s labelled by their headings. The active result has `aria-selected="true"`.
- The number of results ("3 results", "No results") is announced through a `role="status"` line.

## Styling

The dialog is `.ar-palette`. Inside are `.ar-palette__search` (with `.ar-palette__input`), the `.ar-palette__list` of `.ar-palette__group`s (each with a `.ar-palette__heading`), and `.ar-palette__option`s with `.ar-palette__glyph`, `.ar-palette__title`, `.ar-palette__subtitle` and `.ar-palette__shortcut`. The list has `data-empty` when there are no results.

## API reference

### CommandPalette

```ts
class CommandPalette extends Component
```

The `<a-command-palette>` element. Exported from `arethesis/components/command-palette` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `hotkey` | `k` | The letter that opens it with Ctrl or Cmd. `""` turns the shortcut off. Read on each key press |
| `placeholder` | `Type a command or search…` | The search field's placeholder. Can change at any time |

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `addSource(source)` | `(source: PaletteSource) => () => void` | Add a source, or replace the one with the same `id`. Returns a function that removes it (and does nothing if the source has since been replaced) |
| `removeSource(id)` | `(id: string) => void` | Remove the source with this id |
| `open(query?)` | `(query?: string) => void` | Open it, with the search field set to `query` (default `''`) |
| `close()` | `() => void` | Close it |
| `isOpen` | `boolean` (read-only) | Whether it's open |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `palette:open` | `{}` | It opened |
| `palette:close` | `{}` | It closed, by any means |
| `palette:run` | `{ command: PaletteCommand }` | A command was picked, just before its `run` is called |
| `palette:error` | `{ source: string, error: Error }` | A source's `search` failed. `source` is the source's `id` |

### PaletteSource

```ts
interface PaletteSource {
  id: string;
  label: string;
  commands?: () => PaletteCommand[];
  search?: (query: string) => PaletteCommand[] | Promise<PaletteCommand[]>;
  limit?: number;
  order?: number;
}
```

Exported as a type from `arethesis/components`.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | | Unique; adding a source with the same id replaces it |
| `label` | `string` | | The group heading |
| `commands` | `() => PaletteCommand[]` | | All the source's commands; the palette filters them |
| `search` | `(query: string) => PaletteCommand[] \| Promise<PaletteCommand[]>` | | Search yourself, for large or remote data. Called only with a query |
| `limit` | `number` | `8` | Most results shown from this source |
| `order` | `number` | `0` | Lower comes first |

### PaletteCommand

```ts
interface PaletteCommand {
  id: string;
  title: string;
  subtitle?: string;
  keywords?: string[];
  shortcut?: string;
  icon?: string;
  run: () => void | Promise<void>;
}
```

Exported as a type from `arethesis/components`.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Unique across sources; used to remember recent commands |
| `title` | `string` | The text shown and matched |
| `subtitle` | `string` | Shown under the title, and matched with less weight |
| `keywords` | `string[]` | Other words that find this command, never shown |
| `shortcut` | `string` | A shortcut hint shown on the right, such as `"Ctrl+Shift+L"`. Display only: the palette doesn't bind it |
| `icon` | `string` | A short glyph shown before the title |
| `run` | `() => void \| Promise<void>` | Called when the command is picked |

### storeSource()

```ts
function storeSource<T extends object = DataRecord>(options: {
  type: string;
  label: string;
  title: (data: T) => string;
  subtitle?: (data: T) => string;
  icon?: string;
  run: (data: T, id: string) => void;
  limit?: number;
  order?: number;
}): PaletteSource
```

A source that fuzzy-searches the titles and subtitles of every object of `type` in the store. `T` is the shape of their data, `DataRecord` (from `arethesis/core`) by default. It only searches what's already loaded; it doesn't fetch. Its `id` is `store:<type>`, and command ids are `<type>:<id>`. Exported from `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `string` | | The store type to search |
| `label` | `string` | | The group heading |
| `title` | `(data: T) => string` | | Each object's title |
| `subtitle` | `(data: T) => string` | | Each object's subtitle |
| `icon` | `string` | | A glyph for every result |
| `run` | `(data: T, id: string) => void` | | Called with the object's data and id when it's picked |
| `limit` | `number` | `6` | Most results shown |
| `order` | `number` | `0` | Lower comes first |

### PaletteEvents

```ts
interface PaletteEvents {
  'palette:open': Record<string, never>;
  'palette:close': Record<string, never>;
  'palette:run': { command: PaletteCommand };
  'palette:error': { source: string; error: Error };
}
```

The element's events, by name, with their `detail`. A rejection that isn't an `Error` is wrapped in one, with the value as its `cause`. Exported as a type from `arethesis/components`.
