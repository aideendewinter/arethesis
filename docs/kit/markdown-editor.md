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
- **A live preview**, sanitized, beside or instead of the source, kept scrolled to the same place as the source in split view. It updates 120 ms after you stop typing, and you can [render it yourself](#your-own-preview).
- **Find and replace** with Ctrl/Cmd+F. "Replace all" is one edit, so one undo.
- **Undo and redo** of your own edits. Under a `CollabSession`, other people's edits are never undone: the editor follows them through the textarea's `collab:apply` event and adjusts its history.
- **Marks** that highlight ranges, such as comments.
- **Room for your own:** [toolbar commands](#your-own-commands), [uploads](#uploads) of pasted and dropped files, and [suggestions at the caret](#mentions-and-smileys).
- **A character counter**, when there's a [`maxlength`](#a-character-limit).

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

## Your own commands

`addCommand()` puts a button in the toolbar, with the same keyboard support as the others:

```ts
editor.addCommand({
  id: 'spoiler',
  label: 'Spoiler',
  icon: '<svg viewBox="0 0 20 20">…</svg>', // trusted markup, or a glyph such as '☺'
  shortcut: 'Mod+Shift+S',
  after: 'quote',
  run: ed => ed.wrapSelection(':::spoiler\n', '\n:::', { block: true }),
});
editor.removeCommand('task');
```

- You can call it before or after the element is connected.
- A command with the id of an existing one replaces it, built in or not. Replacing or removing `bold`, `italic` or `link` frees its shortcut too.
- The shortcut works while focus is in the editor, and is listed in [shortcut help](../text-and-input.md) under "Editor". Find, undo and redo keep their keys.
- `run` can do anything: open a picker, then call `insertText()` when something is picked. The textarea remembers its selection.

Two methods do most of what commands need, and each call is one undo step:

```ts
editor.wrapSelection('||');                                        // ||selected||, or off again
editor.wrapSelection(':::spoiler\n', '\n:::', { block: true });    // around the selected lines
editor.insertText('🙂');                                            // at the caret
editor.insertText('[title](url)', { select: [1, 6] });             // and select "title"
```

## Your own preview

If your server knows syntax that `renderMarkdown()` doesn't, let it render the preview:

```ts
editor.previewRenderer = async (source, { signal }) => {
  const response = await fetch('/preview', { method: 'POST', body: JSON.stringify({ body: source }), signal });
  if (!response.ok) throw new Error(`Preview failed: ${response.status}`);
  return (await response.json()).html;
};
editor.previewDebounce = 400;
editor.previewSanitize = { preset: 'ugc', allowedAttributes: { '*': ['data-*'] } };
```

- The HTML goes through [`sanitizeHtml`](../utilities.md#sanitizing-html-and-urls) with `previewSanitize`.
- An edit aborts the render before it.
- If rendering fails, the last good preview stays, with a small "Preview unavailable" note, and the error is logged as a warning. The next edit tries again.
- In the split layout, the preview scrolls with the source if its blocks have `data-line` attributes (the 0-based source line) and `previewSanitize` keeps them.

## Uploads

Set `onFiles` to take the files people paste, or drop on the source:

```ts
editor.onFiles = async (files, { insertPlaceholder }) => {
  for (const file of files) {
    const placeholder = insertPlaceholder(`![Uploading ${file.name}…]()`);
    try {
      placeholder.replace(`![${file.name}](attachment:${(await upload(file)).id})`);
    } catch {
      placeholder.remove();
      throw new Error(`Couldn’t upload ${file.name}`);
    }
  }
};
editor.on('editor:error', ({ error }) => toast(error.message, 'error'));
```

- A placeholder is followed through every edit, yours and other people's, even inside its text. Replacing it doesn't move the caret.
- If someone deletes it meanwhile, `replace()` changes nothing and returns `false`.
- Undo takes out the finished image in one step. It never brings a placeholder back.
- The first placeholder goes at the caret, and each later one from the same call on the line after the one before.
- What `onFiles` throws is fired as `editor:error`.
- Pasted text wins over a pasted picture of it, which office apps put on the clipboard too.

For an Attach button, give the files from an `<input type="file">` to `addFiles()`:

```ts
editor.addCommand({ id: 'attach', label: 'Attach', icon: '📎', run: () => fileInput.click() });
fileInput.addEventListener('change', () => editor.addFiles(fileInput.files ?? []));
```

## Mentions and smileys

The [`caret-complete`](../mixins.md#caret-complete) mixin works on the editor's textarea:

```ts
caretCompleteMixin(editor.textarea!, { triggers: [{ trigger: '@', source: searchHandles }] });
```

## A character limit

With a `maxlength` on the textarea, or on the editor (which passes it on), a counter such as "1,204 / 60,000" appears under the editor. It turns into a warning from 90% of the limit, and screen readers are then told the count when typing pauses.

The browser stops people from typing past the limit, but not your code: `insertText()`, toolbar commands and placeholders can exceed it, and the counter then turns red. Check the length on the server.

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
| `maxlength` | | Passed on to the textarea, which shows the counter. Can change at any time |

#### Properties

| Member | Type | Description |
| --- | --- | --- |
| `textarea` | `HTMLTextAreaElement \| null` (read-only) | The textarea being edited |
| `value` | `string` (read-only) | The textarea's text. Set `textarea.value` and call `refresh()` to change it |
| `layout` | `MarkdownLayout` | The current view; setting it sets the attribute |
| `outline` | `OutlineEntry[]` (read-only) | The document's headings |
| `annotations` | `MarkdownMark[]` | Ranges to highlight. Marks with `to` before `from` are dropped |
| `onFiles` | `MarkdownFilesHandler \| null` | Takes pasted and dropped files. Default `null`: the browser handles them |
| `previewRenderer` | `MarkdownPreviewRenderer \| null` | Renders the preview. Default `null`: `renderMarkdown()` |
| `previewDebounce` | `number` | How long after an edit the preview updates, in ms. Default 120 |
| `previewSanitize` | `SanitizeOptions \| undefined` | What's kept of `previewRenderer`'s HTML. Default: the `sanitizeHtml` defaults |

#### Methods

| Member | Type | Description |
| --- | --- | --- |
| `format(command)` | `(command: MarkdownCommand) => void` | Apply a toolbar command to the selection |
| `addCommand(command)` | `(command: MarkdownCustomCommand) => void` | Add a toolbar button, or replace the one with the same id |
| `removeCommand(id)` | `(id: string) => boolean` | Remove a toolbar button and its shortcut. Returns whether it was there. `format()` still works |
| `wrapSelection(before, after?, options?)` | `(before: string, after?: string, options?: { block?: boolean; placeholder?: string }) => void` | Put text around the selection, or take it away if it's there. `after` defaults to `before`. `block` wraps whole lines. `placeholder` stands in for an empty selection: `'text'`, or nothing with `block` |
| `insertText(text, options?)` | `(text: string, options?: { select?: boolean \| [number, number] }) => void` | Insert at the caret, in place of the selection. `select` selects the text, or part of it |
| `addFiles(files)` | `(files: Iterable<File>) => Promise<void>` | Give files to `onFiles`, as if pasted |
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
| `editor:error` | `{ error: Error }` | `onFiles` failed |

### MarkdownEditorEvents

```ts
interface MarkdownEditorEvents {
  'markdown:selection': { from: number; to: number };
  'markdown:outline': OutlineEntry[];
  'markdown:layout': { layout: MarkdownLayout };
  'editor:error': { error: Error };
}
```

The element's events, by name, with their `detail`. Exported as a type from `arethesis/components`.

### MarkdownCommand

```ts
type MarkdownCommand = 'bold' | 'italic' | 'strike' | 'code' | 'heading' | 'quote' | 'bullet' | 'numbered' | 'task' | 'link' | 'codeblock';
```

A formatting command for `format()`, one for each built-in toolbar button. Exported as a type from `arethesis/components`.

### MarkdownCustomCommand

```ts
interface MarkdownCustomCommand {
  id: string;
  label: string;
  icon?: string;
  shortcut?: string;
  after?: string;
  run(editor: MarkdownEditor): void | Promise<void>;
}
```

A command for `addCommand()`. Exported as a type from `arethesis/components`.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | | Its id |
| `label` | `string` | | Its accessible name and tooltip |
| `icon` | `string` | the label | Trusted markup, or a text glyph. Never build it from user input |
| `shortcut` | `string` | none | Such as `'Mod+Shift+S'` |
| `after` | `string` | the end | The id of the command to put it right after |
| `run` | `(editor: MarkdownEditor) => void \| Promise<void>` | | Called when it's pressed, unless the textarea is read-only |

### MarkdownPreviewRenderer

```ts
type MarkdownPreviewRenderer = (source: string, context: { signal: AbortSignal }) => string | Promise<string>;
```

Returns the preview's HTML. Exported as a type from `arethesis/components`.

### MarkdownFilesHandler, MarkdownFilesContext, MarkdownPlaceholder

```ts
type MarkdownFilesHandler = (files: File[], context: MarkdownFilesContext) => void | Promise<void>;

interface MarkdownFilesContext {
  insertPlaceholder(text: string): MarkdownPlaceholder;
}

interface MarkdownPlaceholder {
  replace(text: string): boolean;
  remove(): void;
}
```

For `onFiles`. See [Uploads](#uploads). Exported as types from `arethesis/components`.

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
