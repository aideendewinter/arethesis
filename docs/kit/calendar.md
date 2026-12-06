# Calendar

`<a-calendar>` shows a month of days to move through and pick from, following the WAI-ARIA date grid pattern. It picks a single date or a range, works as a form control, and can show events from a list on their days.

```ts
import 'arethesis/components/calendar';
```

## Picking a date

```html
<label for="start">Start date</label>
<a-calendar id="start" name="start" min="2026-01-01" max="2026-12-31" required></a-calendar>
```

The value is a date as `YYYY-MM-DD`, and that's what the form submits. The calendar opens on the month of its `value`, or on today's month.

```ts
calendar.on('calendar:select', ({ value }) => console.log(value)); // '2026-03-14'
```

## Picking a range

```html
<a-calendar name="trip" selection="range" value="2026-11-02/2026-11-06"></a-calendar>
```

With `selection="range"`, the first pick starts the range and the second ends it, in either order. Escape cancels a range after the first pick. The value is `start/end` (an ISO 8601 interval), and the form gets two entries: `trip[start]` and `trip[end]`.

`selection="none"` turns picking off, for a calendar that only shows events.

## Limits

Dates before `min` or after `max` (both `YYYY-MM-DD`, inclusive), or where `isDisabled` returns `true`, are `aria-disabled` and can't be picked. A value outside `min` and `max` makes the control invalid.

```ts
calendar.configure({ isDisabled: date => date.getDay() === 0 }); // no Sundays
```

## Showing events

```ts
calendar.configure({
  list: { type: 'Event', endpoint: 'listEvents' },
  dateField: 'startsAt',
  label: event => event.title,
  range: { start: 'from', end: 'to' },
});
```

- `list` is a `ListViewConfig` or a `ListView`. Each item goes on the day its `dateField` falls on (default `date`; a dotted path works).
- Each day shows up to three item labels and "+N" for the rest, and reading the day says how many events it has. The label is `label(item)`, or the item's `title` or `name`.
- With `range`, the list's filters are set to the six weeks on screen whenever the month changes: here, `from` is the first date shown and `to` the last, as `YYYY-MM-DD`. The list reloads with the new filters. Only its first page is loaded, so give it a `pageSize` large enough for six weeks of events.
- Picking or clicking a day with items fires `calendar:activate` with the day's items.

The calendar re-renders when the list or any object of its type changes.

Without `range`, the calendar loads the list once, with the filters you gave it, if it isn't loaded already.

## Weeks and language

Weeks start on the locale's first day of the week (from `Intl.Locale`), or on `first-day` (0 is Sunday, 1 is Monday). Day and month names are in the language of the nearest `lang` attribute, or `en-US`. The grid always shows six weeks, so it doesn't change height between months. In right-to-left text, Left and Right swap.

## Moving in code

```ts
calendar.showMonth('2026-07-01');
const { year, month } = calendar.month; // month is 0–11
calendar.on('calendar:month', ({ year, month }) => loadHolidays(year, month));
```

## Keyboard

| Key | Action |
| --- | --- |
| Right / Left | Next / previous day |
| Down / Up | Same day next / previous week |
| Home / End | First / last day of the week |
| Page Down / Page Up | Same day next / previous month (or the month's last day if it's shorter) |
| Shift+Page Down / Shift+Page Up | Same day next / previous year |
| Enter or Space | Pick the focused day |
| Escape | Cancel a range after its first pick |

Moving onto a day in another month shows that month. The previous and next month buttons are ordinary buttons in the tab order.

## Accessibility

- The month is a `role="grid"` table labelled by its heading; the heading is a polite live region, so the new month is announced as it changes.
- Column headers have the short day name, with the full name in `abbr`.
- Each day is a `gridcell` labelled with the full date, "today" for today (also `aria-current="date"`) and its number of events. Only the focused day is in the tab order.
- Days have `aria-selected` when picking is on, and a range grid is `aria-multiselectable`.
- The previous and next buttons are labelled "Previous month" and "Next month".

## Styling

The header is `.ar-calendar__header` with `.ar-calendar__nav` buttons and the `.ar-calendar__title`. The grid is `.ar-calendar__grid`. Days hold `.ar-calendar__day` and, with events, a `.ar-calendar__items` list ending in `.ar-calendar__more`. Days outside the month have `.is-outside`, and a range has `.is-in-range`, `.is-range-start` and `.is-range-end`.

## API reference

### Calendar

```ts
class Calendar<T extends object = DataRecord> extends FormAssociatedComponent<string>
```

The `<a-calendar>` element. `T` is the shape of an event's data, used in `configure()` and the `calendar:activate` event. `DataRecord` is the framework's default type for store and form data, exported from `arethesis/core`. Exported from `arethesis/components/calendar` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `name` | | The form field name |
| `value` | | The starting value: `YYYY-MM-DD`, or `start/end` for a range. Read when first connected |
| `selection` | `single` | `single`, `range` or `none` |
| `min`, `max` | | The first and last dates that can be picked, as `YYYY-MM-DD` |
| `first-day` | the locale's | The first day of the week, 0 (Sunday) to 6 |
| `required` | | A date must be picked |
| `disabled` | | Disables it as a form control |

Changing `min`, `max`, `selection` or `first-day` redraws the month. Changing `selection` also drops a half-picked range.

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `configure(config)` | `<N extends object = T>(config: CalendarConfig<N>) => void` | Show events from a list, and set `isDisabled`. Replaces any earlier configuration |
| `showMonth(date)` | `(date: Date \| string) => void` | Show the month containing `date` (a `Date` or a date string). Fires `calendar:month` if the month changes |
| `month` | `{ year: number; month: number }` (read-only) | The month shown; `month` is 0–11 |
| `value` | `string` | `YYYY-MM-DD`, `start/end`, or `''`. Setting it doesn't fire events |
| `focus()` | | Focuses the focused day |
| `name`, `required`, `disabled`, `form`, `validity`, `checkValidity()`, `setCustomValidity()` | | As on other form controls |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `calendar:select` | `{ value: string, start: string, end: string }` | A date or a whole range was picked. For a single date, `start` and `end` are the date |
| `calendar:month` | `{ year: number, month: number }` | The month shown changed |
| `calendar:activate` | `{ date: string, items: T[] }` | A day with items was picked or clicked |
| `calendar:error` | `{ error: Error }` | Loading the list, or updating its range, failed |
| `input`, `change` | | The value changed from the user |

### CalendarConfig

```ts
interface CalendarConfig<T extends object = DataRecord> {
  list?: ListView | ListViewConfig;
  dateField?: string;
  label?: (item: T) => string;
  range?: { start: string; end: string };
  isDisabled?: (date: Date) => boolean;
}
```

Exported as a type from `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `list` | `ListView \| ListViewConfig` | | Events to show on their days |
| `dateField` | `string` | `'date'` | The field with each item's date |
| `label` | `(item: T) => string` | its `title` or `name` | Each item's text in a day |
| `range` | `{ start: string; end: string }` | | Filter names for the first and last dates on screen, set as the month changes |
| `isDisabled` | `(date: Date) => boolean` | | Dates that can't be picked |

### CalendarEvents

```ts
interface CalendarEvents<T extends object = DataRecord> {
  'calendar:select': { value: string; start: string; end: string };
  'calendar:month': { year: number; month: number };
  'calendar:activate': { date: string; items: T[] };
  'calendar:error': { error: Error };
}
```

The element's events, by name, with their `detail`. Exported as a type from `arethesis/components`.
