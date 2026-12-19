# Diff

`<a-diff>` shows what changed between two texts, such as two revisions of a post.

```ts
import 'arethesis/components/diff';
```

```html
<a-diff before="The quick fox" after="The slow fox"></a-diff>
```

Long texts are easier to pass from code:

```ts
const diff = document.querySelector('a-diff')!;
diff.compare(older.body, newer.body);
```

Additions are `<ins>` and removals `<del>`. Texts are always shown as text, never as HTML.

## Words, lines or characters

`granularity` is `word` (the default), `line` or `character`. Words are found with `Intl.Segmenter`, so it works for languages that don't put spaces between them. Changes that only a space separates are joined: ~~red fox~~ **blue cat**, not ~~red~~ **blue** ~~fox~~ **cat**.

Comparing takes longer the more the texts differ. Beyond 1,500 changes, it finds the lines that changed first and compares words within those. Lines with nothing in common are shown as replaced.

## Side by side

`layout="split"` puts the old and new versions next to each other, or one above the other on narrow screens. The default is `inline`.

## Accessibility

A visually hidden summary comes first: "12 words added, 3 removed", "No changes", or "Only spacing or punctuation changed". Additions are underlined and removals struck through, so color isn't the only difference. In the split layout, the sides are groups labelled "Before" and "After".

## Styling

The parts are `.ar-diff` (with `.ar-diff--inline` or `.ar-diff--split`), `.ar-diff__text`, `.ar-diff__side`, `.ar-diff__heading` and `.ar-diff__summary`. Colors come from `--ar-success`, `--ar-success-soft`, `--ar-danger` and `--ar-danger-soft`.

To build your own view, use [`diffText()`](../utilities.md#difftext).

## API reference

### Diff

```ts
class Diff extends Component
```

The `<a-diff>` element. Exported from `arethesis/components/diff` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `before` | `''` | The old text |
| `after` | `''` | The new text |
| `granularity` | `word` | `word`, `line` or `character` |
| `layout` | `inline` | `inline` or `split` |
| `locale` | the nearest `lang` | The language, for word boundaries |

All of them can change at any time.

#### Properties and methods

| Member | Type | Description |
| --- | --- | --- |
| `compare(before, after)` | `(before: string, after: string) => void` | Compare two texts, instead of those in the attributes. They count until `before` or `after` changes |
| `granularity` | `DiffGranularity` (read-only) | What's compared |
| `parts` | `DiffPart[]` (read-only) | The result, as from [`diffText()`](../utilities.md#difftext) |
| `summary` | `string` (read-only) | The summary for screen readers |

`before` and `after` aren't properties, because every DOM element already has methods with those names.
