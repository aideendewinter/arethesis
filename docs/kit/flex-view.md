# Flex view

`<a-flex-view>` lays out a dashboard of panels. Each panel hosts any component, bound to an object or a list. Users can reorder and resize the panels, and the layout is remembered.

```ts
import 'arethesis/components/flex-view';
```

## Getting started

```html
<a-flex-view id="dashboard"></a-flex-view>
```

```ts
const dashboard = document.querySelector('#dashboard');

dashboard.configure({
  id: 'home',
  gap: '1rem',
  children: [
    { key: 'revenue', title: 'Revenue', component: 'stat-card', binding: { type: 'Metric', id: 'revenue' } },
    { key: 'visitors', title: 'Visitors', component: 'stat-card', binding: { type: 'Metric', id: 'visitors' } },
    {
      key: 'orders',
      title: 'Recent orders',
      component: 'order-list',
      list: { type: 'Order', endpoint: 'listOrders', pageSize: 20 },
      flex: '2',
      minWidth: '24rem',
      scrollable: true,
    },
  ],
});
```

For each child, the view creates a `<section>` panel with a header (when there's a `title`) and the component inside. Once the component's tag is defined, it's bound with `bind(binding, bindConfig)` or `bindList(list, bindConfig)`. A component that isn't an Arethesis [Component](../components.md) (it has no `bind()`) is just rendered.

Set attributes on the component with `attributes`:

```ts
{ key: 'chart', title: 'Traffic', component: 'traffic-chart', attributes: { range: '24h', compact: true } }
```

## Layout

Panels sit in a flex container: a row by default, wrapping onto new rows when they don't fit. Each panel's `flex` (default `'1'`) sets its share, and `minWidth` (default `'16rem'`) and `maxWidth` limit it. Change the container with `direction`, `wrap` and `gap`.

## Reordering

With `reorderable` (the default), users can move panels:

- **Pointer:** drag a panel by its header. Panels without a `title` have no header, so they can only be moved with the keyboard.
- **Keyboard:** focus a panel, press Space or Enter to pick it up, Left and Right to move it, and Space or Enter to drop it. Escape cancels. Each step is announced.

The view emits `layout-change` after a move.

## Resizing

Resizing follows the [window splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/) pattern:

- **Width:** the gap between two panels in the same row is a splitter. Dragging it moves space from one panel to the other, so the row stays full and no panel jumps to another row mid-drag. The last panel in a row is resized through the splitter on its left. There's no splitter at the end of a row, between panels that wrapped onto different rows, or in a `direction: 'column'` view.
- **Keyboard:** splitters are focusable `role="separator"` elements, labelled "Resize Revenue and Visitors". The arrow keys move them 16px (64px with Shift), and Home and End go to the limits. `aria-valuenow` is the left panel's share of the pair, in percent, with `aria-valuemin` and `aria-valuemax` from the panels' limits.
- **Height:** dragging a panel's bottom edge changes its height (at least 120px).
- **Limits:** a panel never goes below its `minWidth` or its flex basis, or above its `maxWidth`.

Set `resizable: false` on a panel to give it a fixed share. It has no splitter or bottom handle, and splitters next to it are hidden.

The view emits `panel-resize` after a width change and `layout-change` after any change.

## Saving the layout

With an `id`, the order and sizes are saved in the store, as an object of type `ArLayout` with that id. With [persistence](../data.md) on, they survive reloads. Widths are saved as `flex-grow` ratios rather than pixels, so a saved layout still fits on a screen of another width. Heights are saved in pixels.

Panels in the config that aren't in the saved order (new ones) go at the end. Give users a way back to the default:

```ts
resetButton.addEventListener('click', () => dashboard.resetLayout());
```

## Accessibility

- Each panel is a `<section>` labelled by its title, with the title as an `<h2>`.
- With `reorderable`, panels are focusable, for keyboard reordering.
- `scrollable: true` makes the panel body a focusable `role="region"`, labelled by the title, so keyboard users can scroll it.
- The container has `aria-label="Dashboard panels"`.

## Styling

| Hook | Use |
| --- | --- |
| `.ar-flex` | The flex container. `--ar-flex-gap` is set to `gap` |
| `.ar-flex__panel` | A panel, with `data-key` |
| `.ar-flex__header` | The panel header (and drag handle) |
| `.ar-flex__body` | The panel body holding the component |
| `.ar-flex__splitter`, `.ar-flex__splitter.is-active` | A splitter, and one being dragged |
| `a-flex-view.is-resizing` | While a splitter is dragged |

## API reference

### FlexView

The `<a-flex-view>` element class. Exported from `arethesis/components` and `arethesis/components/flex-view`. It extends [Component](../components.md).

```ts
class FlexView extends Component {
  configure(config: FlexViewConfig): void;
  resetLayout(): void;
}
```

| Method | Description |
| --- | --- |
| `configure(config)` | Set the panels and render them, in the saved order and sizes if `id` has a saved layout. Calling it again re-renders every panel |
| `resetLayout()` | Delete the saved layout and render the default order and sizes |

Events:

| Event | Detail | When |
| --- | --- | --- |
| `layout-change` | `FlexLayoutChangeDetail`: `{ order: string[] }` | The order or a size changed and was saved. Only fires with an `id` |
| `panel-resize` | `FlexPanelResizeDetail`: `{ key: string, neighbour: string \| undefined }` | A splitter was moved: the panel on its left and the one on its right |

The detail types are exported from `arethesis/components`.

### FlexViewConfig

Type exported from `arethesis/components`.

```ts
interface FlexViewConfig {
  id?: string;
  direction?: 'row' | 'column';
  wrap?: boolean;
  gap?: string;
  reorderable?: boolean;
  children: FlexPanelConfig[];
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | none | Layout id. The order and sizes are saved under it. Without it, nothing is saved |
| `direction` | `'row' \| 'column'` | `'row'` | Flex direction. Width splitters only appear in rows |
| `wrap` | `boolean` | `true` | Let panels wrap onto new rows |
| `gap` | `string` | `'1rem'` | CSS gap between panels |
| `reorderable` | `boolean` | `true` | Let users reorder panels |
| `children` | `FlexPanelConfig[]` | required | The panels, in their default order |

### FlexPanelConfig

Type exported from `arethesis/components`.

```ts
interface FlexPanelConfig {
  key: string;
  component: string;
  title?: string;
  flex?: string;
  minWidth?: string;
  maxWidth?: string;
  attributes?: Record<string, string | number | boolean>;
  binding?: ObjectRef;
  list?: ListViewConfig;
  bindConfig?: BindConfig;
  resizable?: boolean;
  scrollable?: boolean;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` | required | Stable key, used to remember order and size. Also the panel's `data-key` and part of its id |
| `component` | `string` | required | Tag name of the component to render |
| `title` | `string` | none | Header text and the panel's accessible name. The header is the drag handle |
| `flex` | `string` | `'1'` | CSS `flex` value |
| `minWidth` | `string` | `'16rem'` | CSS `min-width` |
| `maxWidth` | `string` | `'none'` | CSS `max-width` |
| `attributes` | `Record<string, string \| number \| boolean>` | none | Attributes set on the component (values are turned into strings) |
| `binding` | `ObjectRef` | none | Bind the component to one object, `{ type, id }` |
| `list` | `ListViewConfig` | none | Bind the component to a list instead. Takes precedence over `binding` |
| `bindConfig` | `BindConfig` | the component's own | Binding options passed to `bind()` or `bindList()` |
| `resizable` | `boolean` | `true` | Allow resizing |
| `scrollable` | `boolean` | `false` | Make the body a focusable region, for keyboard scrolling |
