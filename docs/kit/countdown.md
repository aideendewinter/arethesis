# Countdown

`<a-countdown>` shows the time left until a moment, and fires an event when it comes.

```ts
import 'arethesis/components/countdown';
```

```html
<p>Your next change opens in
  <a-countdown id="opens" to="2027-04-30T18:22:00Z" units="months days time"></a-countdown></p>
<button id="change" disabled>Change handle</button>
```

That reads "4 months 12 days 03:14:07". Enable what was waiting when it ends:

```ts
document.querySelector('#opens')!.addEventListener('countdown:end', () => {
  document.querySelector<HTMLButtonElement>('#change')!.disabled = false;
});
```

The event also fires if the moment had already passed when the element connected, so a page that loads late needs no separate check. Add the listener before the element connects, or in the same script that imports it. It's only a convenience for the page: the server still has to check the time itself.

## Units

`units` lists what to show, separated by spaces: `years`, `months`, `days`, `hours`, `minutes`, `seconds`, and `time` for hours, minutes and seconds as `hh:mm:ss`. The order doesn't matter. The default is `days time`.

- Units at zero are left out, so "0 months 12 days" is just "12 days".
- Years, months and days follow the visitor's calendar. From January 31 to February 28 is one month.
- Without a larger unit, the largest one takes the rest: 49 hours with `units="time"` is `49:00:00`.
- What's left is rounded up to the smallest unit, so it reads zero only once the moment has come.

Unit names and digits follow `locale`, or else the `lang` of the page around the element.

## Timing

All countdowns and [`relative` times](../binding.md#relative-times) share one timer. It only runs while the page is visible. When a hidden page is shown again, everything catches up at once, and `countdown:end` fires then if the moment passed meanwhile.

## Accessibility

The element is a `role="timer"` with `aria-live="off"`, so nothing is announced as it ticks. Screen readers get a calmer label in place of the digits: "4 months, 12 days, 3 hours", and minutes in the last hour. The ticking text is `aria-hidden`.

## Styling

The visible text is `.ar-countdown__value`. The theme gives the element tabular figures, so it doesn't jitter.

## API reference

### Countdown

```ts
class Countdown extends Component
```

The `<a-countdown>` element. Exported from `arethesis/components/countdown` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `to` | | The moment: an ISO date and time, or a date (midnight, local time) |
| `units` | `days time` | What to show |
| `locale` | the nearest `lang` | The language for unit names and digits |

All of them can change at any time.

#### Properties

| Member | Type | Description |
| --- | --- | --- |
| `to` | `Date \| null` | The moment, or `null` if it's missing or isn't a date. Can be set to a `Date`, a string or `null` |
| `remaining` | `number` (read-only) | Time left, in ms |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `countdown:end` | `{ to: Date }` | The moment came. Once for each `to` |

### CountdownEvents

```ts
interface CountdownEvents {
  'countdown:end': { to: Date };
}
```

Exported as a type from `arethesis/components`.

### CountdownUnit

```ts
type CountdownUnit = 'years' | 'months' | 'days' | 'hours' | 'minutes' | 'seconds' | 'time';
```

Exported as a type from `arethesis/components`.
