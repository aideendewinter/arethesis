# Markdown editor

`<a-markdown-editor>` is a Markdown editor around a plain `<textarea>`. The textarea stays the real editing surface, so forms, spellcheck, IME, assistive technology and `CollabSession` all keep working; the editor draws highlighting, line numbers, marks and a preview around and behind it. The Markdown renderer and highlighter it uses are exported too, for rendering Markdown anywhere.

```ts
import 'arethesis/components/markdown-editor';
```

## Setting it up

Put a `<textarea>` inside. Name and label it as you would any textarea; it's what the form submits.

```html
<label for="notes">Notes</label>
<a-markdown-editor layout="split">
  <textarea id="notes" name="notes"># Minutes

- [x] Read the proposal
- [ ] Vote</textarea>
</a-markdown-editor>
```

Without a `<textarea>` child, the element logs an error and does nothing. A textarea without an `id` gets one, so the toolbar can point at it.

## What you get

- **Highlighting** in a layer behind the textarea's transparent text, re-done only for the lines that change. Use a monospaced font (the default) so the layers line up.
- **Line numbers** that follow soft-wrapped lines, and the current line highlighted.
- **A toolbar** for bold, italic, strikethrough, inline code, headings, quotes, bulleted, numbered and task lists, links and code blocks, plus find, and the Write, Split and Preview views.
- **A live preview**, sanitized, beside or instead of the source, kept scrolled to the same place as the source in split view. It updates 120 ms after you stop typing.
- **Find and replace** with Ctrl/Cmd+F. "Replace all" is one edit, so one undo.
- **Undo and redo** of your own edits. Under a `CollabSession`, other people's edits are never undone: the editor follows them through the textarea's `collab:apply` event and adjusts its history.
- **Marks** that highlight ranges, such as comments.

## Layouts

`layout` is `split` (source and preview side by side, the default), `write` (source only) or `preview` (preview only). The toolbar's view buttons set it, and so can you:

```ts
editor.layout = 'preview';
editor.on('markdown:layout', ({ layout }) => localStorage.setItem('md-layout', layout));
```

In `preview`, the textarea is hidden but still there, so collaboration keeps working.

## Formatting

Toolbar buttons and shortcuts apply to the selection:

- **Bold, italic, strikethrough and code** wrap the selection in `**`, `_`, `~~` or a backtick, or insert placeholder text. If the selection is already wrapped, they unwrap it.
- **Heading** cycles the selected lines through `#`, `##`, `###` and back to plain text.
- **Quote, bulleted, numbered and task lists** add their prefix to every selected line, or remove it if every line already has it. Switching between list kinds replaces the marker.
- **Link** wraps the selection as `[text](https://)` and selects the URL to type over.
- **Code block** puts a fenced block around the selected lines.

While typing:

- Enter in a list item or quote continues it: numbered items count up, and task items get a new `[ ]`. Enter on an empty item ends the list.
- Tab and Shift+Tab indent and outdent the selected list items by two spaces. Outside a list, Tab moves focus as usual.

```ts
editor.format('bold');
editor.replaceRange(0, 0, '# Title\n\n');
```

## Marks

Set `annotations` to highlight ranges of the source, such as comments:

```ts
editor.annotations = [
  { id: 'c1', from: 120, to: 164, color: '#c27803' },
  { id: 'c2', from: 300, to: 312, active: true },
];
```

Positions are offsets in the textarea's value. `color` must be a hex, `rgb()` or `hsl()` color; other values (such as color names) are ignored and the default color is used. `active` draws a mark more strongly, for the comment being read.

With a `CollabSession`, map its annotations onto marks. The session keeps their positions right as people edit:

```ts
const session = app.collab.open('notes', editor.textarea!, { user });
session.on('annotations', list => {
  editor.annotations = list.map(a => ({ id: a.id, from: a.from, to: a.to, color: a.user?.color }));
});
```

## Outline and selection

`outline` is the document's headings. `markdown:outline` fires with it whenever it changes, which makes a table of contents easy:

```ts
editor.on('markdown:outline', outline => {
  toc.replaceChildren(...outline.map(h => {
    const button = Object.assign(document.createElement('button'), { textContent: h.text });
    button.style.paddingLeft = `${h.level - 1}em`;
    button.onclick = () => editor.revealOffset(h.offset);
    return button;
  }));
});
editor.on('markdown:selection', ({ from, to }) => (addComment.disabled = from === to));
```

If you change the textarea's value from code without firing an `input` event, call `editor.refresh()`.

## Rendering Markdown

`renderMarkdown()` turns Markdown into sanitized HTML that's safe to insert. Add `class="ar-prose"` to the container to style it with the theme.

```ts
import { renderMarkdown } from 'arethesis/components';

article.className = 'ar-prose';
article.innerHTML = renderMarkdown(source);
```

It supports the CommonMark core most documents use, plus GitHub's tables, task lists and strikethrough:

- ATX headings (`#` to `######`), paragraphs, and hard breaks (two trailing spaces or a backslash);
- emphasis, strong, `code` spans, and backslash escapes;
- fenced code blocks with `` ``` `` or `~~~` (the language becomes `class="language-…"` on the `code`);
- block quotes, horizontal rules, and nested bulleted, numbered and task lists;
- links, images and autolinks (`<https://…>`);
- pipe tables, with alignment from the divider row.

Raw HTML isn't supported: it's shown as text. Setext headings, reference links, footnotes and HTML entities aren't supported either. Text is escaped, URLs go through `sanitizeUrl` (unsafe links become plain text), and the result goes through `sanitizeHtml`. Block elements carry `data-line`, their 0-based source line.

The other functions:

```ts
import { renderInline, markdownOutline, highlightMarkdown, highlightLine, highlightInline } from 'arethesis/components';

renderInline('**Bold** and `code`');        // '<strong>Bold</strong> and <code>code</code>'
markdownOutline('# A\n\n## B');               // [{ level: 1, text: 'A', line: 0, offset: 0 }, …]
highlightMarkdown('# Title\n**bold**');      // one HTML string per line
```

## Keyboard

In the textarea:

| Key | Action |
| --- | --- |
| Ctrl/Cmd+B | Bold |
| Ctrl/Cmd+I | Italic |
| Ctrl/Cmd+K | Link |
| Ctrl/Cmd+F | Open find and replace |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y | Redo |
| Enter | Continue a list or quote; end it on an empty item |
| Tab / Shift+Tab | Indent / outdent list items |
| Escape | Close find and replace |

In the toolbar, which is one tab stop:

| Key | Action |
| --- | --- |
| Right / Left | Next / previous button, wrapping |
| Home / End | First / last button |

In find and replace:

| Key | Action |
| --- | --- |
| Enter (in Find) | Next match |
| Shift+Enter (in Find) | Previous match |
| Enter (in Replace) | Replace the current match and move on |
| Escape | Close, and return to the textarea |

The browser's own undo and redo (from the Edit menu or the context menu) go through the editor's history too.

## Accessibility

- The toolbar is a `role="toolbar"` labelled "Formatting", with `aria-controls` pointing at the textarea. Buttons have labels and tooltips that name their shortcuts. The view buttons are a group labelled "View" with `aria-pressed`.
- The highlight, marks and line-number layers are `aria-hidden`; screen readers read the textarea.
- The preview is a focusable `role="region"` labelled "Preview".
- Find and replace is a `role="search"` region. The match count ("3 of 12", "No results", "Replaced 12") is announced politely.
- Task list items in the preview have a check mark with `role="img"` and the label "Done" or "Not done".

## Styling

The element gets the `ar-md` class. Set these custom properties on it or an ancestor:

| Property | Default | Description |
| --- | --- | --- |
| `--ar-md-height` | `32rem` | The height of the editing area |
| `--ar-md-font` | `0.95rem/1.7 var(--ar-font-mono)` | The source's font shorthand |
| `--ar-md-pad` | `1rem 1.25rem 2rem` | The source's padding |

Highlighted source uses `md-*` classes: `md-h` and `md-h1` to `md-h6`, `md-strong`, `md-em`, `md-del`, `md-code`, `md-codeblock`, `md-fence`, `md-lang`, `md-link`, `md-url`, `md-quote`, `md-list`, `md-task` (with `is-done`), `md-hr` and `md-punct`. Marks are `.ar-md__mark` (with `.is-active`), and find matches `.ar-md__match` (with `.is-current`).

## API reference

### MarkdownEditor

```ts
class MarkdownEditor extends Component
```

The `<a-markdown-editor>` element. Exported from `arethesis/components/markdown-editor` and `arethesis/components`.

#### Attributes

| Attribute | Default | Description |
| --- | --- | --- |
| `layout` | `split` | `split`, `write` or `preview`. Can change at any time |

#### Properties

| Member | Type | Description |
| --- | --- | --- |
| `textarea` | `HTMLTextAreaElement \| null` (read-only) | The textarea being edited |
| `value` | `string` (read-only) | The textarea's text. Set `textarea.value` and call `refresh()` to change it |
| `layout` | `MarkdownLayout` | The current view; setting it sets the attribute |
| `outline` | `OutlineEntry[]` (read-only) | The document's headings |
| `annotations` | `MarkdownMark[]` | Ranges to highlight. Marks with `to` before `from` are dropped |

#### Methods

| Member | Type | Description |
| --- | --- | --- |
| `format(command)` | `(command: MarkdownCommand) => void` | Apply a toolbar command to the selection |
| `replaceRange(from, to, text, select?)` | `(from: number, to: number, text: string, select?: [number, number]) => void` | Replace a range as a user edit (it fires `input` and is undoable), then select `select`. Does nothing on a read-only textarea |
| `undo()` | `() => boolean` | Undo your last edit. Returns whether there was one. The textarea's `input` event has `inputType: 'historyUndo'` |
| `redo()` | `() => boolean` | Redo your last undone edit. Returns whether there was one. The `input` event has `inputType: 'historyRedo'` |
| `openFind()` | `() => void` | Show find and replace, filled with the selection if it's on one line |
| `closeFind()` | `() => void` | Hide find and replace, and focus the textarea |
| `findNext(direction?)` | `(direction?: 1 \| -1) => void` | Move to the next (`1`, the default) or previous (`-1`) match |
| `replaceCurrent()` | `() => void` | Replace the current match and move to the next |
| `replaceAll()` | `() => void` | Replace every match, as one undo step |
| `revealOffset(offset, moveCaret?)` | `(offset: number, moveCaret?: boolean) => void` | Scroll the source so `offset` is visible. With `moveCaret` (the default), also focus the textarea and put the caret there |
| `refresh()` | `() => void` | Re-read the textarea after changing its value from code without an `input` event |

#### Events

| Event | Detail | When |
| --- | --- | --- |
| `markdown:selection` | `{ from: number, to: number }` | The selection or caret moved |
| `markdown:outline` | `OutlineEntry[]` | The headings changed (and once on connect) |
| `markdown:layout` | `{ layout: MarkdownLayout }` | The layout was applied, on connect and on every change |

### MarkdownEditorEvents

```ts
interface MarkdownEditorEvents {
  'markdown:selection': { from: number; to: number };
  'markdown:outline': OutlineEntry[];
  'markdown:layout': { layout: MarkdownLayout };
}
```

The element's events, by name, with their `detail`. Exported as a type from `arethesis/components`.

### MarkdownCommand

```ts
type MarkdownCommand = 'bold' | 'italic' | 'strike' | 'code' | 'heading' | 'quote' | 'bullet' | 'numbered' | 'task' | 'link' | 'codeblock';
```

A formatting command for `format()`, one for each toolbar button. Exported as a type from `arethesis/components`.

### MarkdownLayout

```ts
type MarkdownLayout = 'split' | 'write' | 'preview';
```

Exported as a type from `arethesis/components`.

### MarkdownMark

```ts
interface MarkdownMark {
  id: string;
  from: number;
  to: number;
  color?: string;
  active?: boolean;
}
```

A highlighted range. Exported as a type from `arethesis/components`.

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Your id for the mark |
| `from` | `number` | Start offset in the source |
| `to` | `number` | End offset (exclusive) |
| `color` | `string` | A hex, `rgb()` or `hsl()` color. Other values are ignored |
| `active` | `boolean` | Draw it more strongly |

### renderMarkdown()

```ts
function renderMarkdown(source: string): string
```

Render Markdown to sanitized HTML. Exported from `arethesis/components`.

### renderInline()

```ts
function renderInline(text: string): string
```

Render one block's inline Markdown (emphasis, code, links, images, autolinks, strikethrough, escapes and hard breaks) to HTML. Text is escaped and URLs are checked, but the result isn't passed through `sanitizeHtml` the way `renderMarkdown()`'s is. Exported from `arethesis/components`.

### markdownOutline()

```ts
function markdownOutline(source: string): OutlineEntry[]
```

The ATX headings of a document, skipping those inside fenced code blocks. Exported from `arethesis/components`.

### OutlineEntry

```ts
interface OutlineEntry {
  level: number;
  text: string;
  line: number;
  offset: number;
}
```

Exported as a type from `arethesis/components`.

| Field | Type | Description |
| --- | --- | --- |
| `level` | `number` | 1 to 6 |
| `text` | `string` | The heading's text, without `*`, `_`, backticks and `~` |
| `line` | `number` | The 0-based source line |
| `offset` | `number` | The offset of the heading's first character in the source |

### highlightMarkdown()

```ts
function highlightMarkdown(source: string): string[]
```

Highlight a whole document. Returns one HTML string per line, whose text is exactly the source's (escaped and wrapped in `md-*` spans), so it lines up with the source in a monospaced font. Exported from `arethesis/components`.

### highlightLine()

```ts
function highlightLine(line: string, state: LineState): { html: string; state: LineState }
```

Highlight one line, given the state the previous line returned. Pass `{ fence: null }` for the first line. Returns the line's HTML and the state for the next line. Exported from `arethesis/components`.

| Param | Type | Description |
| --- | --- | --- |
| `line` | `string` | The line, without its newline |
| `state` | `LineState` | The state after the previous line |

### highlightInline()

```ts
function highlightInline(text: string): string
```

Highlight inline Markdown only: code spans, links, autolinks, strong, emphasis, strikethrough and escapes. Exported from `arethesis/components`.

### LineState

```ts
interface LineState {
  fence: string | null;
}
```

What `highlightLine()` carries from one line to the next: the opening fence (such as `` ``` ``) while inside a code block, or `null`. Exported as a type from `arethesis/components`.
