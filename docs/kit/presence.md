# Presence

`<a-presence>` shows who else is here, as a row of avatars. Point it at a collaborative session and it follows people joining, leaving and changing their name or color.

```ts
import 'arethesis/components/presence';
```

## Showing a session

```html
<a-presence max="4" announce aria-label="People editing"></a-presence>
```

```ts
import type { Presence } from 'arethesis/components/presence';

const presence = document.querySelector<Presence>('a-presence')!;
presence.self = { name: 'Hypatia', color: '#1d4b98' };       // shown first, as "(you)"
presence.session = app.collab.open('doc-1', textarea, { user: presence.self });
```

The session can be a `CollabSession` (see [Collaboration](../collaboration.md)), or anything with the same shape: a `peers` array and an `on('presence', listener)` method that returns a function to stop. The element only needs that shape, so importing it adds no collaboration code to your bundle.

```ts
presence.session = {
  peers: [{ clientId: 'c1', user: { name: 'Theano' } }],
  on: (event, listener) => myChannel.subscribe(listener),
};
```

Set `session` to `null` to show only `self`. While the element is out of the page, it stops listening to the session, and it catches up when it's put back.

## Avatars

- Each avatar shows initials (from the first and last words of the name) on the person's color. Someone without a color gets a stable one picked from their name, from a palette of eight dark colors.
- The initials are black or white, whichever has more contrast on the color.
- A peer without a name is shown as "Guest".
- Each avatar is focusable and shows the person's name in a tooltip. You are "Hypatia (you)".

## Many people

Past `max` people (default 5), the row shows the first `max - 1` and a "+N" button. The button opens a list of everyone. Escape (focus goes back to the button) or a click elsewhere closes it.

## Announcing changes

With `announce`, people joining and leaving are announced to screen readers. Only changes made while `announce` is set are announced. Changes are gathered for a second, so a crowd arriving is one message, such as "Theano, Hipparchia and 3 more joined. Aspasia left."

## Helpers

The functions the element uses are exported for your own avatars and cursors:

```ts
import { initials, colorFor, textOn } from 'arethesis/components';

initials('Hypatia of Alexandria'); // 'HA'
colorFor('Hypatia');               // the same color every time
textOn('#1d4b98');                 // '#fff'
```

## Accessibility

- The avatars are a list, labelled by the element's `aria-label` (default "People here"). Each item contains the name as visually hidden text; the initials are `aria-hidden`.
- The "+N" button is labelled "N more: show everyone", with `aria-expanded` and `aria-controls` pointing at the list it opens.

## Styling

The row is `.ar-presence`, with `.ar-presence__person` items holding a `.ar-presence__avatar`. The overflow button is `.ar-presence__more` and its list `.ar-presence__panel`.

## API reference

### Presence

```ts
class Presence extends Component
```

The `<a-presence>` element. Exported from `arethesis/components/presence` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `max` | `5` | The most avatars in the row, counting the "+N" button. At least 1. Can change at any time |
| `announce` | off | Announce people joining and leaving |
| `aria-label` | `People here` | The list's accessible name, read when it's built |

#### Properties

| Member | Type | Description |
| --- | --- | --- |
| `session` | `PresenceSource \| null` | The session whose people to show |
| `self` | `CollabUser \| null` | You (`{ id?, name, color? }`), shown first as "(you)" |
| `people` | `Array<{ id, name, color, self }>` (read-only) | Everyone shown, you first. `id` is `'self'` for you and the peer's `clientId` for others; `color` is filled in with `colorFor()` |

The element fires no events of its own.

### PresenceSource

```ts
interface PresenceSource {
  readonly peers: RemoteCursor[];
  on(event: 'presence', listener: (peers: RemoteCursor[]) => void): () => void;
}
```

What `<a-presence>` needs from a session. `CollabSession` has it. Exported as a type from `arethesis/components`.

| Member | Type | Description |
| --- | --- | --- |
| `peers` | `RemoteCursor[]` | The other people here: `{ clientId, user?: { name, color? } }` |
| `on('presence', listener)` | | Called when people join, leave or change; returns a function that stops |

### initials()

```ts
function initials(name: string): string
```

Initials from the first and last words of a name, upper-cased: "Hypatia of Alexandria" gives "HA", "Sappho" gives "S", and an empty name gives "?". Exported from `arethesis/components`.

### colorFor()

```ts
function colorFor(name: string): string
```

A stable hex color for a name, from a palette of eight colors that all take white text. Exported from `arethesis/components`.

### textOn()

```ts
function textOn(color: string): '#000' | '#fff'
```

Black or white, whichever has more contrast (by WCAG relative luminance) on `color`. Takes `#rgb`, `#rrggbb`, `rgb()` or `rgba()`; anything else gives `'#fff'`. Exported from `arethesis/components`.
