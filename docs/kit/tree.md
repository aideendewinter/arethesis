# Tree

`<a-tree>` is a tree whose branches load as they're opened, following the WAI-ARIA tree pattern. The top level is a [list view](../concepts.md), and so is each node's children, so they page, cache and update over SSE like any other list. With `selection` and a `name`, it's also a form control that submits the selected ids.

```ts
import 'arethesis/components/tree';
```

## Setting it up

```html
<a-tree id="folders" name="folders" aria-label="Folders"></a-tree>
```

```ts
import type { Tree } from 'arethesis/components/tree';

interface Folder { id: string; name: string; childCount: number; shared: boolean }

const tree = document.querySelector<Tree>('#folders')!;
tree.configure<Folder>({
  root: { type: 'Folder', endpoint: 'listFolders', filters: { parent: 'root' } },
  children: folder => folder.childCount
    ? { type: 'Folder', endpoint: 'listFolders', filters: { parent: folder.id } }
    : null,
  hasChildren: folder => folder.childCount > 0,
  label: 'name',
  selection: 'multi',
  expanded: ['docs'],
  render: (el, folder) => el.classList.toggle('is-shared', folder.shared),
});
```

- `root` is the top-level list: a `ListViewConfig`, or a `ListView` you already have.
- `children(node)` returns the list config for a node's children, or `null` for a leaf. It's called the first time the node opens, and the list is loaded then.
- `hasChildren(node)` says whether a node can open before its children are loaded. Without it, a node is a branch when `children(node)` isn't `null`.
- `label` is a field name (a dotted path works), or a function. A node whose data isn't in the store yet shows its id.
- `render(element, node)` runs each time a node's element is drawn, for icons, badges or classes.

The tree subscribes to its lists and to the root type in the store, so new, removed and changed objects show up without a reload.

## Keys and paths

A node is identified by its key: the ids from the top joined by `/`, such as `"docs/2026/reports"`. The same object can appear twice in a tree under different keys. Use keys with `toggle()`, `expanded` and `expandedKeys`.

```ts
tree.toggle('docs/2026');          // open or close
tree.toggle('docs/2026', true);    // open
localStorage.setItem('open', JSON.stringify(tree.expandedKeys));
```

Clicking a branch's arrow opens or closes it too.

`toggle()` only works on a node that's rendered and has children. To open nodes deep in the tree at first, pass all their keys from the top in `expanded`.

## Paging

When a list has more pages, it ends in a "Show more" item. Clicking it, or pressing Enter or Space on it, loads the next page.

## Selection

`selection` is `'none'` (the default), `'single'` or `'multi'`.

- A click selects a node. In a multi-select tree, Ctrl/Cmd+click and Space add it to or remove it from the selection.
- Enter and a double click activate a node: they select it (replacing the selection) and fire `tree:activate`.
- `value` is the selected ids, as an array. Setting it changes the selection without firing events.
- With a `name`, the tree submits one form entry per selected id. `required` works, and a form reset clears the selection.

```ts
tree.on('tree:select', ({ ids }) => showFolders(ids));
tree.on('tree:activate', ({ data }) => openFolder(data));
```

## Keyboard

| Key | Action |
| --- | --- |
| Down / Up | Next / previous visible node |
| Right | Open a closed node; on an open node, move to its first child |
| Left | Close an open node; on a closed node or a leaf, move to its parent |
| Home / End | First / last visible node |
| `*` | Open every sibling of the current node |
| Enter | Activate (and select) the node, or load more on "Show more" |
| Space | Select the node, or toggle it in a multi-select tree |
| A letter | Jump to the next node whose label starts with the typed text (typed within half a second) |

## Accessibility

- A `role="tree"` list of flat `role="treeitem"` items, each with `aria-level`, `aria-setsize`, `aria-posinset`, and `aria-expanded` on branches. `aria-setsize` is the list's total count when the server reports one.
- `aria-selected` on every node when `selection` isn't `'none'`, and `aria-multiselectable` on a multi-select tree.
- A branch whose children are loading is `aria-busy`, and so is the tree while its root list loads.
- One node is in the tab order at a time. When a branch closes with focus inside it, focus moves to the branch.
- The element's `aria-label` is copied to the tree when it's built. `<label for>` also names it.

## Styling

Items are `.ar-tree__item` (with `.ar-tree__more` for "Show more"), holding `.ar-tree__toggle` and `.ar-tree__label`. Each item sets `--ar-tree-depth` (0 at the top) for indentation.

## API reference

### Tree

```ts
class Tree<T extends object = DataRecord> extends FormAssociatedComponent<string[]>
```

The `<a-tree>` element. `T` is the shape of a node's data, used in `configure()` and the `tree:activate` event. `DataRecord` is the framework's default type for store and form data, exported from `arethesis/core`. Exported from `arethesis/components/tree` and `arethesis/components`.

#### Attributes

| Attribute | Description |
| --- | --- |
| `name` | The form field name. Without it, nothing is submitted |
| `required` | At least one node must be selected |
| `disabled` | Disables it as a form control |
| `aria-label` | The tree's accessible name, read when it's built |

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `configure(config)` | `<N extends object = T>(config: TreeConfig<N>) => void` | Set up the tree. Replaces any earlier configuration and starts loading |
| `toggle(key, expanded?)` | `(key: string, expanded?: boolean) => void` | Open or close a node. Toggles when `expanded` is left out |
| `expandedKeys` | `string[]` (read-only) | Keys of the open nodes |
| `value` | `string[]` | The selected ids |
| `focus()` | | Focuses the node in the tab order |
| `name`, `required`, `disabled`, `form`, `validity`, `checkValidity()`, `setCustomValidity()` | | As on other form controls |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `tree:select` | `{ ids: string[] }` | The selection changed from a click or key |
| `tree:toggle` | `{ key: string, id: string, expanded: boolean }` | A node opened or closed, once for each node `*` opens |
| `tree:activate` | `{ key: string, id: string, data: T \| undefined }` | Enter or a double click on a node. `data` is `undefined` if the node's object isn't in the store |
| `tree:error` | `{ error: Error }` | A list failed to load |
| `input`, `change` | | The selection changed from the user |

### TreeConfig

```ts
interface TreeConfig<T extends object = DataRecord> {
  root: ListView | ListViewConfig;
  children: (node: T) => ListViewConfig | null;
  hasChildren?: (node: T) => boolean;
  label?: string | ((node: T) => string);
  render?: (element: HTMLElement, node: T) => void;
  selection?: 'none' | 'single' | 'multi';
  expanded?: string[];
}
```

Exported as a type from `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `root` | `ListView \| ListViewConfig` | | The top-level nodes |
| `children` | `(node: T) => ListViewConfig \| null` | | The list of a node's children, or `null` for a leaf |
| `hasChildren` | `(node: T) => boolean` | `children(node) !== null` | Whether a node can be opened, before its children are loaded |
| `label` | `string \| ((node: T) => string)` | `'name'` | A field name or a function for each node's text |
| `render` | `(element: HTMLElement, node: T) => void` | | Add details to a node's element |
| `selection` | `'none' \| 'single' \| 'multi'` | `'none'` | How many nodes can be selected |
| `expanded` | `string[]` | `[]` | Keys of nodes to open at first |

### TreeEvents

```ts
interface TreeEvents<T extends object = DataRecord> {
  'tree:select': { ids: string[] };
  'tree:toggle': { key: string; id: string; expanded: boolean };
  'tree:activate': { key: string; id: string; data: T | undefined };
  'tree:error': { error: Error };
}
```

The element's events, by name, with their `detail`. Exported as a type from `arethesis/components`.

```ts
tree.on<TreeEvents<Folder>['tree:activate']>('tree:activate', ({ data }) => data && openFolder(data));
```
