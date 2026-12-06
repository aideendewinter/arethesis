# List

`<a-list>` is a list you write in HTML, with no JavaScript. Write the item markup in a `<template>`, point the list at an endpoint, and it loads, renders, updates live and pages with infinite scroll.

```ts
import 'arethesis/components/list';
```

## Getting started

```html
<a-list data-list="listPeople" data-filters='{"team":"core"}' data-page-size="20" infinite aria-label="Core team">
  <template data-item>
    <li>
      <b data-bind="name"></b>
      <span data-bind="role" data-display="badge"></span>
      <time data-bind="joined" data-display="relative"></time>
    </li>
  </template>
  <template data-empty><li>Nobody yet.</li></template>
  <template data-loading><li class="ar-skeleton"></li></template>
  <template data-error><li>Couldn't load. <button data-retry>Retry</button></li></template>
</a-list>
```

`data-list` names a registered list endpoint (see [HTTP](../http.md)). The object type comes from the endpoint's `type`, or from `data-type`. The list is a ListView in the store, so it's cached, shared with any other view of the same list, and kept current by live updates (see [Data](../data.md)).

## Templates

The list reads its `<template>` children once, when it first connects, then removes them:

| Template | Rendered |
| --- | --- |
| `<template data-item>` (or a template with none of the others) | Once per item |
| `<template data-empty>` | When the list has no items |
| `<template data-loading>` | While the first page loads |
| `<template data-error>` | When loading fails. Put the message in `[data-error-message]`, and a `[data-retry]` button retries |

Items go in a container the list creates: a `<ul>` if the item template's root is an `<li>`, otherwise a `<div>`. Choose another tag with `data-tag`, such as `data-tag="ol"`. The container has the class `ar-list`, and gets the list's `aria-label`.

Each rendered item gets `data-id` with the object's id. Items are reused when the list changes, so focus and scroll position survive updates.

## Fields

Every element with `data-bind` in the item template shows one field of the object:

| Attribute | Meaning |
| --- | --- |
| `data-bind` | The field, or a dotted path such as `address.city` |
| `data-display` | The display type: `text`, `date`, `relative`, `currency`, `number`, `percent`, `badge`, `link`, `image` and others (see [binding](../binding.md)) |
| `data-format` | A date pattern for `date`, `datetime` and `time`, such as `MMM D, YYYY` |
| `data-attribute` | Write the value to this attribute instead of the text. URLs are sanitized |

The same field can appear more than once, with different displays:

```html
<template data-item>
  <li>
    <a data-bind="url" data-attribute="href"><span data-bind="title"></span></a>
    <time data-bind="published" data-attribute="datetime"></time>
    <span data-bind="published" data-display="relative"></span>
  </li>
</template>
```

## Paging and long lists

- **`infinite`:** load the next page when the end of the list comes within `data-threshold` px (default 300) of the screen.
- **`virtualize`** (or `virtualize="css"`): every item stays in the DOM, but the browser skips rendering the ones off screen (`content-visibility`). Find in page and screen readers still see them all.
- **`virtualize="window"`:** only the items on screen are in the DOM, with spacers for the rest. Items must be one height: it's measured from the first item, or set with `data-item-size` (in px). `data-scroller` says what scrolls: a selector inside the list, `self`, or `viewport` (the page, the default).

```html
<a-list data-list="listLogs" data-page-size="200" infinite virtualize="window" data-item-size="28" data-scroller="self" style="display:block; height:30rem; overflow:auto">
  <template data-item><div class="log"><span data-bind="message"></span></div></template>
</a-list>
```

## Accessibility

Items with a list-like role get `aria-posinset` and `aria-setsize`, so screen readers say "12 of 340" even when only some items are rendered. That's `<li>` and `<article>` elements, and elements with `role` `listitem`, `option`, `article`, `treeitem` or `menuitem`. `aria-setsize` is the endpoint's total count when it gives one, `-1` while more pages may follow, and otherwise the number of items.

Give the list a name with `aria-label` when there's no visible heading.

## From code

`<a-list>` is a [Component](../components.md), so you can bind it from code instead of with `data-list`:

```ts
const list = document.querySelector('a-list');
const view = list.bindList({ type: 'Person', endpoint: 'listPeople', filters: { team: 'core' } });
await list.refetch(); // reload
```

The fields and templates come from the markup. A binding config passed as `bindList()`'s second argument is applied on top: each option you give replaces the one read from the markup, so `fields` replaces every field.

```ts
list.bindList({ type: 'Person', endpoint: 'listPeople' }, {
  fields: { name: { selector: 'b', format: v => String(v).toUpperCase() } },
});
```

## API reference

### List

The `<a-list>` element class. Exported from `arethesis/components` and `arethesis/components/list`. It extends [Component](../components.md) and adds no methods of its own.

```ts
class List extends Component {}
```

Attributes:

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `data-list` | endpoint name | none | The list endpoint to load |
| `data-type` | string | the endpoint's `type` | The object type, when the endpoint doesn't set one |
| `data-filters` | JSON object | `{}` | Filters sent to the endpoint |
| `data-page-size` | number | the ListView default (50) | Items per page |
| `data-source` | `Type:id` | none | Bind one object instead of a list (from Component) |
| `data-tag` | tag name | `ul` for `<li>` items, else `div` | The items container's tag |
| `aria-label` | string | none | Copied to the items container |
| `infinite` | boolean | off | Load more on scroll |
| `data-threshold` | number (px) | `300` | Distance from the end that triggers the next page |
| `virtualize` | `''`, `css` or `window` | off | Virtualization mode. Bare `virtualize` means `css` |
| `data-item-size` | number (px) | measured | Item height for `virtualize="window"` |
| `data-scroller` | selector, `self` or `viewport` | `viewport` | What scrolls, for `virtualize="window"` |

Item template attributes: `data-bind`, `data-display`, `data-format` and `data-attribute` (see Fields, above).
