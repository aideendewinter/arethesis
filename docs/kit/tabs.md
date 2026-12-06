# Tabs

`<a-tabs>` turns plain markup into tabs, following the WAI-ARIA tabs pattern. Before scripts run, or without them, the content reads as headings and sections. With them, the headings become a tab list.

```ts
import 'arethesis/components/tabs';
```

## Headings and sections

Mark each tab's heading with `data-tab`. The element that follows a heading is its panel.

```html
<a-tabs aria-label="Account" data-hash>
  <h3 data-tab>Profile</h3>
  <section id="profile">…</section>

  <h3 data-tab>Billing</h3>
  <section id="billing">
    <template data-lazy>
      <invoice-list data-list="listInvoices"></invoice-list>
    </template>
  </section>
</a-tabs>
```

On connect, each heading is replaced by a `<button role="tab">` with the heading's text, inside a new `role="tablist"` at the top. The element's `aria-label` is copied to the tab list. A heading without a following element is skipped.

## Your own tab list

You can also write the tab list yourself. Panels are matched by `aria-controls`, or else by order among the element's `role="tabpanel"` children.

```html
<a-tabs>
  <div role="tablist" aria-label="Reports">
    <button role="tab" aria-controls="daily">Daily</button>
    <button role="tab" aria-controls="weekly" aria-selected="true">Weekly</button>
    <button role="tab" aria-disabled="true">Monthly</button>
  </div>
  <div role="tabpanel" id="daily">…</div>
  <div role="tabpanel" id="weekly">…</div>
  <div role="tabpanel">…</div>
</a-tabs>
```

Tabs and panels without an `id` get one, and each panel gets `aria-labelledby` pointing at its tab.

## Choosing the first tab

The first tab shown is, in order:

1. With `data-hash`, the tab whose panel id is in the URL hash.
2. A tab with `aria-selected="true"` in your markup.
3. The `selected` attribute, a 0-based index: `<a-tabs selected="2">`.
4. The first tab.

No `tabs:change` event fires for the first tab.

## Keeping the tab in the URL

With `data-hash`, opening a tab writes its panel's id to the URL hash (with `history.replaceState`, so it adds no history entry), and a link to `#billing` opens that tab, on load and whenever the hash changes.

## Lazy panels

A `<template data-lazy>` that is a direct child of a panel is replaced by its content the first time the panel is shown. Components inside it don't connect, or fetch anything, until then.

## Find in page

Hidden panels get `hidden="until-found"`, not `hidden`. The browser's find-in-page still searches them, and when it finds a match in one, its tab opens.

## Opening a tab from code

```ts
const tabs = document.querySelector('a-tabs')!;
tabs.select(1, { focus: true });
tabs.on('tabs:change', ({ index, panel }) => {
  analytics.track('tab', panel.id);
});
console.log(tabs.selectedIndex);
```

## Keyboard

| Key | Action |
| --- | --- |
| Right / Left | Next / previous tab, wrapping (reversed in right-to-left text) |
| Down / Up | Next / previous tab, with `orientation="vertical"` |
| Home / End | First / last tab |
| Enter or Space | Open the focused tab, with `activation="manual"` |
| Tab | Moves from the tab list into the open panel |

Disabled tabs (`disabled` or `aria-disabled="true"`) are skipped. By default a tab opens as soon as it's focused. With `activation="manual"`, the arrow keys only move focus, and Enter or Space opens the tab.

## Accessibility

- The tab list has `role="tablist"` and `aria-orientation`; tabs have `role="tab"`, `aria-selected` and `aria-controls`; panels have `role="tabpanel"` and `aria-labelledby`.
- Only the open tab is in the tab order (a roving `tabindex`).
- A panel with no focusable content gets `tabindex="0"`, so keyboard users can reach it with Tab.

## API reference

### Tabs

```ts
class Tabs extends Component
```

The `<a-tabs>` element. Exported from `arethesis/components/tabs` and `arethesis/components`.

#### Attributes

| Attribute | Description |
| --- | --- |
| `aria-label` | The tab list's accessible name (copied when the list is built from headings) |
| `orientation` | `vertical` for a vertical tab list (Up and Down keys). Default horizontal |
| `activation` | `manual` to open tabs with Enter or Space only. Default: tabs open on focus |
| `selected` | 0-based index of the first tab to show |
| `data-hash` | Keep the open tab's panel id in the URL hash, and follow hash changes |

All attributes are read when the element is first connected; `orientation` and `activation` are also read on each key press.

#### Markup attributes

| Attribute | On | Description |
| --- | --- | --- |
| `data-tab` | A direct child heading | Makes the heading a tab; the next element is its panel |
| `data-lazy` | A `<template>` directly inside a panel | Rendered the first time the panel is shown |

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `select(index, options?)` | `(index: number, options?: { focus?: boolean; silent?: boolean }) => void` | Show a tab. `focus` moves focus to it; `silent` skips the event and the URL update. Out-of-range indexes are ignored |
| `selectedIndex` | `number` (read-only) | The open tab's index, or `-1` before the element is built |
| `tabs` | `HTMLElement[]` (read-only) | The tab elements, in order |
| `panels` | `HTMLElement[]` (read-only) | The panels, in the same order |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `tabs:change` | `{ index: number, tab: HTMLElement, panel: HTMLElement }` | A different tab opened, unless `select()` was called with `silent` |

### TabsEvents

```ts
interface TabsEvents {
  'tabs:change': { index: number; tab: HTMLElement; panel: HTMLElement };
}
```

The element's events, by name, with their `detail`. Exported as a type from `arethesis/components`.
