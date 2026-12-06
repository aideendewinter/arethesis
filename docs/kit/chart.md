# Chart

`<a-chart>` draws line, area, bar and stacked-bar charts in SVG, with no dependencies. Charts stream new points, resize with their container, and can be read with the keyboard or a screen reader.

```ts
import 'arethesis/components/chart';
```

## Getting started

```html
<a-chart id="traffic"></a-chart>
```

```ts
const chart = document.querySelector('#traffic');

chart.configure({
  type: 'line',
  label: 'Requests per second',
  series: [{ key: 'web', label: 'Web' }, { key: 'api', label: 'API' }],
  x: { type: 'time' },
  y: { format: v => `${v}/s` },
  data: [
    { x: Date.now() - 2000, web: 120, api: 80 },
    { x: Date.now() - 1000, web: 126, api: 84 },
  ],
});
```

Each row has an `x` and one value per series `key`. A value that's missing, `null`, or not a finite number is a gap: lines skip it and the tooltip shows a dash.

## Chart types

| `type` | Draws |
| --- | --- |
| `'line'` | 2px lines with a dot on the latest value |
| `'area'` | Lines with a wash down to zero. The y axis always includes 0 |
| `'bar'` | Bars side by side for each x, at most 24px wide, with 2px gaps and rounded data ends. Negative values hang below zero |
| `'stacked-bar'` | One bar per x, with series stacked in order. Negative values are treated as 0 |

The x axis type changes how line and area points are spaced:

- `'time'` (timestamps in ms, or `Date`s) and `'number'` place points by their value, so uneven gaps show.
- `'category'`, or no type, spaces points evenly.
- Bars always sit in even bands, one per row.

## Streaming

`push()` adds a point at the end. With `maxPoints`, the oldest points drop off, so a live chart keeps a moving window:

```ts
chart.configure({ type: 'area', label: 'CPU', series: [{ key: 'cpu', label: 'CPU %' }], x: { type: 'time' }, y: { min: 0, max: 100 }, maxPoints: 60 });

source.addEventListener('message', (e) => {
  const { at, cpu } = JSON.parse(e.data);
  chart.push({ x: at, cpu });
});
```

`setData(rows)` replaces every point. Changes are drawn on the next animation frame, so pushing many points at once draws once. `redraw()` draws immediately.

## Formatting

`x.format` and `y.format` format values everywhere they appear: axis labels, the tooltip, announcements and the data table.

```ts
chart.configure({
  type: 'bar',
  label: 'Tribute by year',
  series: [{ key: 'talents', label: 'Talents' }],
  x: { type: 'category' },
  y: { format: v => `${v} T` },
  data: [{ x: '454 BC', talents: 460 }, { x: '443 BC', talents: 390 }, { x: '425 BC', talents: 1460 }],
});
```

Without `x.format`, time values show as a time of day (hours, minutes and seconds), numbers use the locale's format, and categories show as is. Without `y.format`, values use the locale's number format with up to 2 decimals, and axis labels of 10,000 or more are compact (`12K`).

The y axis uses "nice" ticks (1, 2, 2.5 or 5 times a power of ten) from the data's range. Fix either end with `y.min` and `y.max`.

## Colors

Series take `--ar-chart-1` to `--ar-chart-6` in order (the seventh series starts again at 1). Both theme palettes check their chart colors for color-vision deficiency on neighbouring pairs, in light and dark. Hiding a series never changes the others' colors.

Give a series its own color with `color`:

```ts
series: [{ key: 'errors', label: 'Errors', color: 'var(--ar-danger)' }]
```

Colors are written into style attributes, so only plain color values are accepted: hex, `rgb()`, `hsl()`, `oklch()`, `oklab()` (and their `a` forms), `var(--name)`, or a color keyword. Anything else falls back to the series' palette color.

## Reading the chart

- **Hover:** a crosshair (a band for bars) follows the pointer, with one tooltip listing every visible series at that point.
- **Keyboard:** the plot is focusable. Focusing it shows the latest point. Left and Right step through the points, Home and End jump to the ends, and Escape hides the readout. Each point is announced, such as "10:42:05 AM: Web 131/s, API 77/s".
- **Legend:** with two or more series, legend buttons (`aria-pressed`) show and hide series. The last visible series can't be hidden.
- **Data table:** every chart keeps a table of its data, visually hidden but available to screen readers. The "Table" button in the legend shows it.

## Sparklines

`sparkline: true` draws just the line: no axes, legend, tooltip or table button. The plot is 40px tall by default and becomes a `role="img"` named by `label`. Use it in stat tiles:

```ts
spark.configure({ type: 'line', label: 'Revenue, last 30 days', sparkline: true, series: [{ key: 'v', label: 'Revenue' }], data: last30 });
```

## Accessibility

- The plot is a `role="group"` with `aria-roledescription="chart"` and an `aria-label` from `label` plus a hint to use the arrow keys. The SVG itself is hidden from assistive technology.
- Values are read from a polite live region as you move through points.
- The data table has a caption (the label), column headers (`Time` or `X`, then each visible series) and row headers.

## Styling

| Hook | Use |
| --- | --- |
| `--ar-chart-1` … `--ar-chart-6` | Series colors |
| `height` option | Plot height in px. Default 220, or 40 for sparklines |
| `.ar-chart`, `.ar-chart--spark` | The element (classes added on configure) |
| `.ar-chart__legend`, `.ar-chart__key`, `.ar-chart__swatch` | The legend and its buttons |
| `.ar-chart__plot` | The plot area holding the SVG and tooltip |
| `.ar-chart__grid`, `.ar-chart__grid.is-zero`, `.ar-chart__tick` | Gridlines, the zero line, and axis labels |
| `.ar-chart__line`, `.ar-chart__area`, `.ar-chart__bar`, `.ar-chart__dot` | The marks |
| `.ar-chart__crosshair`, `.ar-chart__band`, `.ar-chart__tooltip` | The hover readout |
| `.ar-chart__table` | The data table |

The chart fills its container's width and redraws when it resizes.

## API reference

### Chart

The `<a-chart>` element class. Exported from `arethesis/components` and `arethesis/components/chart`. It extends [Component](../components.md).

```ts
class Chart extends Component {
  configure(config: ChartConfig): void;
  readonly config: ChartConfig | null;
  readonly data: readonly ChartRow[];
  setData(rows: ChartRow[]): void;
  push(row: ChartRow): void;
  setSeriesVisible(key: string, visible: boolean): void;
  redraw(): void;
}
```

| Member | Description |
| --- | --- |
| `configure(config)` | Set up or replace the chart. Resets hidden series and the readout position |
| `config` | The current configuration, or `null` |
| `data` | The points currently drawn, after `maxPoints` trimming |
| `setData(rows)` | Replace every point |
| `push(row)` | Add a point at the end, dropping the oldest beyond `maxPoints` |
| `setSeriesVisible(key, visible)` | Show or hide a series. Its color doesn't change |
| `redraw()` | Draw now instead of on the next frame |

The chart emits no events of its own.

### ChartConfig

Type exported from `arethesis/components`.

```ts
interface ChartConfig {
  type: ChartType;
  label: string;
  series: ChartSeries[];
  data?: ChartRow[];
  x?: { type?: 'time' | 'number' | 'category'; format?: (x: ChartX) => string };
  y?: { min?: number; max?: number; format?: (value: number) => string; label?: string };
  maxPoints?: number;
  height?: number;
  sparkline?: boolean;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `ChartType` | required | `'line'`, `'area'`, `'bar'` or `'stacked-bar'` |
| `label` | `string` | required | Accessible name, and the data table's caption |
| `series` | `ChartSeries[]` | required | The series, in order |
| `data` | `ChartRow[]` | `[]` | The initial points, oldest first |
| `x.type` | `'time' \| 'number' \| 'category'` | evenly spaced | How line and area points are spaced. `'time'` also titles the table's first column "Time" |
| `x.format` | `(x: ChartX) => string` | time of day, number or text | Format x values |
| `y.min` | `number` | from the data | Lowest value shown. Bars and areas include 0 by default |
| `y.max` | `number` | from the data | Highest value shown |
| `y.format` | `(value: number) => string` | locale number format | Format y values |
| `y.label` | `string` | none | Reserved. Not drawn yet |
| `maxPoints` | `number` | unlimited | Keep at most this many points |
| `height` | `number` | `220` (`40` for sparklines) | Plot height in px |
| `sparkline` | `boolean` | `false` | Draw just the line, as a labelled image |

### ChartSeries

Type exported from `arethesis/components`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` | required | The row field holding this series' values |
| `label` | `string` | required | Name in the legend, tooltip, announcements and table |
| `color` | `string` | `var(--ar-chart-N)` by position | A plain CSS color |

### ChartRow

```ts
interface ChartRow {
  x: ChartX;
  [key: string]: ChartX | null | undefined;
}
```

One point: its `x`, and a number per series key. A series value that's missing, `null`, or not a finite number is a gap.

### ChartX

```ts
type ChartX = number | string | Date;
```

A timestamp in ms or a `Date` for time axes, a number, or a category name.

### ChartType

```ts
type ChartType = 'line' | 'area' | 'bar' | 'stacked-bar';
```

### niceTicks

```ts
function niceTicks(min: number, max: number, count?: number): number[];
```

Axis ticks covering `min` to `max`, about `count` of them (default 5), at steps of 1, 2, 2.5 or 5 times a power of ten. When `min` equals `max`, the range is padded on both sides. Non-finite input returns `[0]`. Exported from `arethesis/components`.

```ts
niceTicks(0, 87);     // [0, 20, 40, 60, 80, 100]
niceTicks(3, 3);      // [0, 2, 4, 6]
```
