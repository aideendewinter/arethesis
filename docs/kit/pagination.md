# Pagination

`<a-pagination>` renders page links that are real links: crawlers follow them, and middle clicks and "Copy link" work. You can still load pages without a full navigation.

```ts
import 'arethesis/components/pagination';
```

```html
<a-pagination page="3" pages="41" href="/forums/t/12-hello/?page={page}"></a-pagination>
```

It shows links to the first and previous pages, the pages around the current one (with "…" where there are more), the next and last pages, and a "Go to page" field. With one page or none, it's empty.

## Loading pages yourself

Without any code, the links navigate. To load the page in place, cancel `pagination:navigate`, then set `page` when it's there:

```ts
pager.addEventListener('pagination:navigate', async e => {
  e.preventDefault();
  const { page, href } = e.detail;
  await showTopicPage(page);
  history.pushState(null, '', href);
  pager.page = page;
});
```

The event only fires for plain clicks and the "Go to page" field. Ctrl, Cmd, Shift and middle clicks are the browser's. Handle `popstate` too, so Back works.

In TypeScript, type the event with `CustomEvent<PaginationEvents['pagination:navigate']>`.

When `page` changes, keyboard focus stays on the same control, or moves to the current page if that control is no longer a link.

## Server-rendered markup

With `data-hydrate`, the element keeps the links the server rendered, and takes them over: a click on a link to one of the pages fires `pagination:navigate`. It draws its own links the first time an attribute changes.

```html
<a-pagination data-hydrate page="3" pages="41" href="/forums/t/12-hello/?page={page}">
  <nav class="ar-pagination" aria-label="Pagination">
    <ul class="ar-pagination__list">
      <li><a class="ar-pagination__link" href="/forums/t/12-hello/?page=2" rel="prev" aria-label="Previous page">‹</a></li>
      <li><a class="ar-pagination__link" href="/forums/t/12-hello/?page=3" aria-current="page" aria-label="Page 3">3</a></li>
      <li><a class="ar-pagination__link" href="/forums/t/12-hello/?page=4" rel="next" aria-label="Next page">›</a></li>
    </ul>
  </nav>
</a-pagination>
```

Links are recognized by their URL, compared with `href`. If yours are written differently (the first page without `?page=1`, say), add `data-page="1"` to them. Other links inside are left alone.

## Accessibility

- The links are in a `<nav>` named by the element's `aria-label`, or "Pagination". Name each one if a page has two.
- The current page has `aria-current="page"`. Links are labelled "Page 3", "Next page" and so on.
- At either end, the links that lead nowhere stay in place without an `href`, with `aria-disabled="true"`.

## Styling

The parts are `.ar-pagination`, `.ar-pagination__list`, `.ar-pagination__link`, `.ar-pagination__gap`, `.ar-pagination__go` (the form), `.ar-pagination__input` and `.ar-pagination__button`. To leave out the "Go to page" field: `.ar-pagination__go { display: none }`.

## API reference

### Pagination

```ts
class Pagination extends Component
```

The `<a-pagination>` element. Exported from `arethesis/components/pagination` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `page` | `1` | The current page, from 1 |
| `pages` | `1` | How many pages there are |
| `href` | `?page={page}` | The URL of a page. Every `{page}` is replaced by its number. Unsafe URLs are dropped, as by [`sanitizeUrl`](../utilities.md#sanitizeurl) |
| `window` | `2` | How many page numbers to show on each side of the current one |
| `aria-label` | `Pagination` | The name of the `<nav>` |
| `data-hydrate` | | Keep the server's markup |

All but `data-hydrate` can change at any time.

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `page` | `number` | The current page, limited to 1 to `pages`. Setting it sets the attribute, and fires no event |
| `pages` | `number` | How many pages there are |
| `hrefFor(page)` | `(page: number) => string` | The URL of a page |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `pagination:navigate` | `{ page: number, href: string }` | A page was picked. Cancelable: unless you cancel it, the browser goes to `href`, an absolute URL |

### PaginationEvents

```ts
interface PaginationEvents {
  'pagination:navigate': { page: number; href: string };
}
```

Exported as a type from `arethesis/components`.
