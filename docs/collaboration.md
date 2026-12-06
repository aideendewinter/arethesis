# Collaborative editing

Arethesis lets several people edit the same plain-text document at once, in an ordinary `<textarea>`. Edits are merged with operational transformation (OT), so everyone ends up with the same text no matter who typed first. You also get live cursors, per-user undo and comments that stay attached to their text.

The pieces, from the top down:

- `app.collab` and `CollabSession`: connect a textarea (or your own editor) to a shared document
- `TextareaAdapter`, `CursorOverlay`, `UndoManager`: the editor glue a session uses, exported so you can reuse them
- `CollabServer` and `OTDocumentServer`: a reference server you can run in Node, a worker or a mock backend
- `TextOperation` and `OTClient`: the OT core, if you want to build your own protocol

Sessions run over the [WebSocket](realtime.md), so you need the `websocket` option.

## Getting started

```ts
import { getArethesis } from 'arethesis';

const app = getArethesis();
await app.init({ websocket: { url: 'wss://api.example.com/collab' } });

const textarea = document.querySelector('textarea')!;
const session = app.collab.open('doc-42', textarea, {
  user: { id: 'u-1', name: 'Alice', color: '#7c3aed' },
  undo: true,
});

session.on('status', s => (statusEl.textContent = s)); // connecting | syncing | synced | offline
session.on('presence', peers => renderAvatars(peers));

// When the user leaves the page or the document:
session.close();
```

With the lean `arethesis/core`, import `arethesis/collab` to enable `app.collab`. It needs `arethesis/realtime` for the WebSocket too:

```ts
import { getArethesis } from 'arethesis/core';
import 'arethesis/realtime';
import 'arethesis/collab';
```

`app.collab` throws if collaboration isn't loaded, and `open()` throws if no `websocket` was configured.

## What a session does

When you open a session:

1. The textarea becomes read-only and gets `aria-busy="true"`, because anything typed before the document loads would be overwritten.
2. The session subscribes to the channel `doc:<docId>` and sends `collab:join` (connecting the WebSocket first if needed).
3. The server answers with the document. The session puts it in the textarea, restores the textarea's own `readOnly`, removes `aria-busy`, and fires `ready`.
4. From then on, every edit is sent as an operation, and other people's edits are applied as they arrive, keeping your caret and scroll position where they belong.

The `status` tells you where things stand:

| Status | Meaning |
| --- | --- |
| `connecting` | Joining, rejoining after a reconnect, or reloading after a rejected edit |
| `syncing` | Your latest edits haven't been acknowledged yet |
| `synced` | The server has everything you typed |
| `offline` | The WebSocket isn't open. You can keep typing |

### Working offline

Edits made while offline are kept. When the WebSocket reconnects, the session rejoins with the last revision it saw. The server sends back the operations it missed, including your own in-flight one if the server got it, and the session resends the rest, so nothing is lost or applied twice.

If the server can't replay (the reference server can't when it doesn't have that revision, for example after a restart that lost its history), it sends the whole document instead. The session then takes the server's text, and edits that never reached the server are lost. When that changes the text, the session fires `reset` with the text it had, so you can tell the user and offer it back:

```ts
session.on('reset', ({ reason, previous, content }) => {
  showBanner('Some of your changes could not be saved.', {
    action: 'Copy my version',
    onAction: () => navigator.clipboard.writeText(previous),
  });
});
```

### When the server rejects an edit

If the server rejects one of your edits (`collab:error` naming its `opId`), the session fires `error`, then reloads: it rejoins without a revision, takes the server's document, and fires `reset` with `reason: 'rejected'` if the text changed. Your edits that weren't acknowledged yet are discarded, and editing carries on from the server's text. A rejection usually means the client and server disagree about the document, so starting over from the server's copy is the only safe way to keep everyone in step.

## Presence and cursors

`session.peers` and the `presence` event give you the other people in the document, each a `RemoteCursor`:

```ts
session.on('presence', peers => {
  avatars.replaceChildren(...peers.map(p => avatar(p.user?.name ?? 'Guest', p.user?.color)));
});
```

Their selections are already mapped to your local document, even while your own edits are in flight.

For a `<textarea>`, the session also draws everyone's carets, name labels and selections over it with a `CursorOverlay`. Pass `cursors: false` to turn that off, for example when you draw them yourself. Text inputs never get an overlay.

Your own selection is sent at most once every `presenceInterval` ms (50 by default), along with your `user`.

The [`<a-presence>`](kit/presence.md) element shows avatars for a session's peers.

## Undo and redo

Pass `undo: true` for per-user undo. Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y and the browser's Edit menu then revert only your own edits, even after other people have typed around them. Without it, the browser's own undo applies, which knows nothing about remote edits and can undo other people's text.

```ts
const session = app.collab.open('doc-42', textarea, { undo: true });

undoButton.onclick = () => session.undo();
redoButton.onclick = () => session.redo();
session.on('change', () => {
  undoButton.disabled = !session.canUndo;
  redoButton.disabled = !session.canRedo;
});
```

Typing in quick succession is grouped into one undo step: runs of single insertions or single deletions less than 800 ms apart, broken at new lines and whenever someone else's edit arrives.

## Comments

Annotations are ranges that stay attached to their text as everyone edits. Typing right at either end stays outside the range. Deleting the text collapses the range (`from === to`), so you can still show the comment as "on deleted text".

```ts
const { selectionStart, selectionEnd } = textarea;
const id = session.annotate(selectionStart, selectionEnd, 'Which world?'); // local positions

session.updateAnnotation(id, { resolved: true, replies: [{ body: 'This one.', user, createdAt: Date.now() }] });
session.removeAnnotation(id);

session.on('annotations', list => renderComments(list)); // in document order, local positions
```

`annotate()` returns the id at once, but the comment appears in `annotations` only after the server has stored it. A comment made while your edits are still in flight is sent once they're acknowledged, so its positions always refer to a revision the server knows. The server stores comments with the document and sends them to everyone who joins.

`updateAnnotation()` sends only the fields you pass. `replies` replaces the whole list, so send the existing replies plus the new one.

## Decorating the textarea

`TextareaAdapter` fires a `collab:apply` event on the textarea whenever it changes the value itself: the initial load, a remote edit, or an undo or redo. Highlighters and other decorations can listen for it as well as `input`:

```ts
textarea.addEventListener('collab:apply', e => {
  const { op, remote } = (e as CustomEvent<CollabApplyDetail>).detail;
  if (op === null) rehighlightAll();            // the whole value was replaced
  else rehighlightChanged(op);
});
```

`op` is null for the initial load. `remote` is false only for your own undo and redo. [`<a-markdown-editor>`](kit/markdown-editor.md) uses this to keep its preview and its own undo history in step.

## Running the server

`CollabServer` implements the server side of the protocol for any number of documents and clients. It doesn't care about the transport: you give it a `send` function and feed it the messages each client sends. It keeps documents in memory.

Here it is in Node with the `ws` package:

```ts
import { WebSocketServer, type WebSocket } from 'ws';
import { CollabServer } from 'arethesis/realtime';

const sockets = new Map<string, WebSocket>();
const docs = new Map<string, string>(await loadAllDocuments()); // docId → text

const collab = new CollabServer(
  (clientId, message) => sockets.get(clientId)?.send(JSON.stringify(message)),
  docId => docs.get(docId) ?? '',
);

const wss = new WebSocketServer({ port: 8080 });
wss.on('connection', socket => {
  const id = crypto.randomUUID();
  sockets.set(id, socket);
  socket.on('message', raw => {
    const message = JSON.parse(String(raw));
    if (typeof message.type === 'string' && message.type.startsWith('collab:')) collab.handle(id, message);
    // Anything else (subscribe, unsubscribe, ping, your own messages) is yours to handle.
  });
  socket.on('close', () => {
    collab.disconnect(id);
    sockets.delete(id);
  });
});
```

`CollabServer` and `OTDocumentServer` are plain TypeScript with no DOM or Node dependencies, so they also run in a worker or inside a mock backend for tests.

### Saving documents

`loadDocument` is called synchronously the first time a document is opened, so load what you need beforehand (as above) or keep a cache. To save, read the document from `collab.document(docId)`:

```ts
setInterval(() => {
  for (const docId of openDocIds) {
    const doc = collab.document(docId);
    saveDocument(docId, doc.document, [...doc.annotations.values()]);
  }
}, 5000);
```

To restore saved comments, put them in `doc.annotations` before anyone joins:

```ts
const doc = collab.document('doc-42');
for (const a of await loadComments('doc-42')) doc.annotations.set(a.id, a);
```

Each document keeps its whole operation history in memory, so a very long-lived document grows. Restarting with the saved text resets the history; clients that reconnect afterwards get the full document instead of a replay.

### Access control

`CollabServer` doesn't authenticate anyone: any client can join any document it names. Check who the user is when the socket connects (the WebSocket manager sends the access token as `?token=`, see [Real-time](realtime.md)), and only pass on messages for documents they may open:

```ts
socket.on('message', raw => {
  const message = JSON.parse(String(raw));
  const docId = String(message.channel ?? '').replace(/^doc:/, '');
  if (!message.type?.startsWith('collab:') || !canEdit(user, docId)) return;
  collab.handle(id, message);
});
```

The server stamps comments with the `user` the client joined with. If you need to trust authors, set `message.payload.user` from your own session data on `collab:join` before calling `handle()`.

## The wire protocol

If you write your own server, this is what it has to speak. Every message is a JSON [`WebSocketMessage`](realtime.md) with `channel: 'doc:<docId>'`. Operations are `TextOperation` JSON: an array where a positive number retains that many characters, a string inserts it and a negative number deletes that many. Positions count UTF-16 code units, like JavaScript strings.

### Client to server

| Type | Payload | When |
| --- | --- | --- |
| `collab:join` | `{ user?, revision? }` | On open and after every reconnect. `revision` is present when rejoining: the last revision the client saw |
| `collab:op` | `{ revision, op, opId }` | A local edit. `op` applies to the document at `revision`. `opId` is unique per client |
| `collab:presence` | `{ selection, user? }` | The selection moved (throttled) |
| `collab:annotate` | `{ action, annotation, revision }` | Add, update or remove a comment. Positions are at `revision` |
| `collab:leave` | none | `session.close()` while connected |

The WebSocket manager also sends `subscribe` and `unsubscribe` for the channel, and `ping`. A collaboration server can ignore them.

### Server to client

| Type | Payload | When |
| --- | --- | --- |
| `collab:init` | `{ content, revision, clientId, peers, since, missed?, annotations }` | Reply to `collab:join` |
| `collab:ack` | `{ revision, opId }` | To the sender, once its operation is applied |
| `collab:op` | `{ op, revision, clientId }` | To everyone else: the operation as applied (transformed) |
| `collab:presence` | `{ clientId, user?, selection?, revision? }` | Someone joined or moved their selection |
| `collab:leave` | `{ clientId }` | Someone left or disconnected |
| `collab:annotate` | `{ action, annotation, revision }` | To everyone, including the sender: the stored comment, positions at `revision` |
| `collab:error` | `{ message, opId? }` | An operation or comment was rejected. With the `opId` of the client's in-flight operation, the client reloads |

In `collab:init`:

| Field | Description |
| --- | --- |
| `content` | The current text |
| `revision` | The current revision (the number of operations applied so far) |
| `clientId` | The id the server gives this connection |
| `peers` | The other clients: `{ clientId, user?, selection? }` |
| `since` | The revision `missed` starts from, or `null` if the server isn't replaying |
| `missed` | When rejoining: the operations since the client's revision, as `{ op, opId? }`, in order |
| `annotations` | Every comment, positions at `revision` |

### Server rules

- Keep one history per document and apply operations one at a time.
- An operation made at an older revision is transformed against every operation since, with the incoming operation as the first argument: `op = TextOperation.transform(op, concurrent)[0]`. Clients rely on this to break ties when two people insert at the same place.
- Send the `collab:ack` to the sender and the transformed `collab:op` to everyone else, each in the same order you apply operations. The client counts acks and operations to keep its revision.
- Clients ignore an ack whose `opId` isn't the one they're waiting for, and a `collab:op` with their own `clientId`.
- On a rejoin, include the client's own operations in `missed` with their `opId`. That's how the client learns that an operation it sent before the disconnect was applied.
- If you send `since: null` (or no `missed`), the client starts over from `content`.
- If you reject an operation, send `collab:error` with its `opId`. The client discards its unacknowledged edits and sends `collab:join` without a `revision`, so answer that with the whole document. Don't send an ack for a rejected operation.

`OTDocumentServer` does the transforming and the bookkeeping for one document, if you want to keep it and only replace the transport.

## Writing your own editor adapter

A session talks to the editor through an `EditorAdapter`. `TextareaAdapter` is the one used for textareas and inputs. For any other editor, implement the interface and pass the adapter to `open()` instead of an element:

```ts
import { TextOperation, type EditorAdapter } from 'arethesis';

// `editor` stands in for your editor's API.
class MyEditorAdapter implements EditorAdapter {
  private previous = editor.getText();
  private off: Array<() => void> = [];

  getValue() {
    return editor.getText();
  }

  setValue(value: string) {
    this.previous = value;
    editor.setText(value);
  }

  applyOperation(op: TextOperation) {
    const { anchor, head } = this.getSelection();
    this.previous = op.apply(this.previous);
    editor.setText(this.previous);
    // Keep your own caret where it was: stickLeft = true.
    editor.setSelection(op.transformIndex(anchor, true), op.transformIndex(head, true));
  }

  getSelection() {
    return { anchor: editor.selectionAnchor, head: editor.selectionHead };
  }

  attach(onEdit: (op: TextOperation) => void, onSelect: (s: { anchor: number; head: number }) => void) {
    this.off.push(editor.onChange(() => {
      const next = editor.getText();
      if (next === this.previous) return;
      const op = TextOperation.fromDiff(this.previous, next);
      this.previous = next;
      onEdit(op);
    }));
    this.off.push(editor.onSelectionChange(() => onSelect(this.getSelection())));
  }

  destroy() {
    this.off.forEach(fn => fn());
  }
}

const session = app.collab.open('doc-42', new MyEditorAdapter());
```

A few things to get right:

- `onEdit` must be called once per local change, with an operation from the previous value to the new one. `TextOperation.fromDiff()` works for any single change. If your editor reports changes in detail, build the operation yourself to keep multi-cursor edits precise.
- Don't call `onEdit` for changes made by `setValue()`, `applyOperation()` or `applyLocal()`.
- For undo with `{ undo: true }`, implement `applyLocal(op, caret)` (apply the operation, put the caret at `caret`) and `attachHistory(undo, redo)` (route your editor's undo and redo commands to the callbacks). Without `applyLocal`, `session.undo()` does nothing.

## Building on the OT core

You don't need any of this to use `app.collab`, but it's there if you're building something else: a different editor model, a different transport, or tests.

```ts
import { TextOperation } from 'arethesis/realtime';

const doc = 'Hello world';
const a = new TextOperation().retain(5).insert(',').retain(6);        // Alice: 'Hello, world'
const b = new TextOperation().retain(11).insert('!');                 // Bob:   'Hello world!'

const [a2, b2] = TextOperation.transform(a, b);
b2.apply(a.apply(doc)); // 'Hello, world!'
a2.apply(b.apply(doc)); // 'Hello, world!'
```

`OTClient` is the client half of the protocol: it keeps at most one operation in flight and composes later edits into a buffer until the ack arrives.

```ts
import { OTClient, TextOperation } from 'arethesis/realtime';

const client = new OTClient(init.revision, {
  send: (revision, op) => socket.send(JSON.stringify({ type: 'op', revision, op })),
  apply: op => (text = op.apply(text)),
});

client.applyClient(TextOperation.fromDiff(text, newText)); // a local edit
client.applyServer(TextOperation.fromJSON(message.op));     // someone else's
client.serverAck();                                         // ours was applied
```

## API reference

`CollabSession`, `CollabManager`, `TextareaAdapter`, `CursorOverlay`, `caretCoordinates`, `rangeRects`, `UndoManager`, `caretAfter`, `transformRange` and `mapRange`, and the types `CollabEvents`, `CollabOptions`, `CollabStatus`, `EditorAdapter`, `CollabApplyDetail`, `UndoManagerOptions` and `TextRange`, are exported from `arethesis/collab`.

`TextOperation`, `OTClient`, `OTDocumentServer`, `CollabServer`, and the types `OpComponent`, `OTClientState`, `OTClientCallbacks`, `CollabUser`, `CollabSelection`, `RemoteCursor`, `CollabAnnotation`, `AnnotatePayload`, `PresencePayload`, `CollabJoinPayload`, `CollabInitPayload`, `CollabOpPayload`, `CollabAckPayload`, `CollabLeavePayload`, `CollabErrorPayload`, `CollabPayloads`, `CollabMessage` and `CollabMessageType`, are exported from `arethesis/realtime`.

`arethesis` exports all of them.

### app.collab

```ts
readonly collab: CollabManager;
```

The `CollabManager` of the app instance, using `app.ws`. Throws if collaboration isn't loaded (`import 'arethesis/collab'`).

### CollabManager

```ts
class CollabManager {
  constructor(getWs: () => WebSocketManager | null);
  open(docId: string, target: HTMLTextAreaElement | HTMLInputElement | EditorAdapter, options?: CollabOptions): CollabSession;
  closeAll(): void;
}
```

Opens sessions on a WebSocket. `open()` throws if `getWs()` returns null. Each call creates a new session; open a document once per editor.

`closeAll()` closes every session opened here that is still open, for example when the app shuts down. A session leaves the manager's list when it closes, however it is closed.

`open()` takes:

| Param | Type | Description |
| --- | --- | --- |
| `docId` | `string` | Document id. The channel is `doc:<docId>` |
| `target` | `HTMLTextAreaElement \| HTMLInputElement \| EditorAdapter` | A textarea or text input (wrapped in a `TextareaAdapter`), or your own adapter |
| `options` | `CollabOptions` | See below |

### CollabOptions

```ts
interface CollabOptions {
  user?: CollabUser;
  cursors?: boolean;
  presenceInterval?: number;
  undo?: boolean;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `user` | `CollabUser` | none | Who you are: shown to others in presence and cursor labels, and used as comment author |
| `cursors` | `boolean` | `true` | Draw remote cursors over a textarea |
| `presenceInterval` | `number` | `50` | Minimum time between presence updates, in ms |
| `undo` | `boolean` | `false` | Per-user undo and redo, replacing the browser's |

### CollabSession

```ts
class CollabSession extends Emitter<CollabEvents> {
  constructor(ws: WebSocketManager, docId: string, target: HTMLTextAreaElement | HTMLInputElement | EditorAdapter, options?: CollabOptions);
  readonly docId: string;
  readonly channel: string;
  clientId: string | null;
  readonly status: CollabStatus;
  readonly content: string;
  readonly revision: number;
  readonly peers: RemoteCursor[];
  readonly annotations: CollabAnnotation[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  undo(): boolean;
  redo(): boolean;
  annotate(from: number, to: number, body: string, id?: string): string;
  updateAnnotation(id: string, changes: Partial<Omit<CollabAnnotation, 'id'>>): void;
  removeAnnotation(id: string): void;
  close(): void;
  on<K extends keyof CollabEvents>(event: K, listener: (payload: CollabEvents[K]) => void): () => void;
  once<K extends keyof CollabEvents>(event: K, listener: (payload: CollabEvents[K]) => void): () => void;
  off<K extends keyof CollabEvents>(event: K, listener: (payload: CollabEvents[K]) => void): void;
}
```

One open document. Usually created with `app.collab.open()`.

| Member | Description |
| --- | --- |
| `docId` | The document id |
| `channel` | `doc:<docId>` |
| `clientId` | This connection's id from the server; null until the first `collab:init` |
| `status` | Current `CollabStatus` |
| `content` | The local text |
| `revision` | The last server revision seen; 0 before the first sync |
| `peers` | The other collaborators, selections in local positions |
| `annotations` | Comments in document order, positions in local positions |
| `canUndo`, `canRedo` | Whether `undo()` or `redo()` would do anything. Always false without `undo: true` |
| `undo()` | Undo your last edit. Returns whether anything changed. Needs `undo: true` |
| `redo()` | Redo your last undone edit. Returns whether anything changed |
| `annotate(from, to, body, id?)` | Comment on a local range (the ends may be in either order). Returns the id; a random one unless you pass `id` |
| `updateAnnotation(id, changes)` | Change `body`, `resolved`, `replies`, or the range (`from` and `to` together, local positions) |
| `removeAnnotation(id)` | Delete a comment for everyone |
| `close()` | Fire `close`, send `collab:leave` (if connected), remove every listener, the overlay and the adapter's listeners, and restore the textarea's `readOnly` if it was still loading. Calling it again does nothing |
| `on()`, `once()`, `off()` | Listen for events. `on()` and `once()` return an unsubscribe function |

### CollabEvents

```ts
type CollabEvents = {
  change: { content: string; remote: boolean };
  presence: RemoteCursor[];
  status: CollabStatus;
  error: { message: string };
  ready: { content: string; revision: number };
  annotations: CollabAnnotation[];
  reset: { reason: 'rejected' | 'rejoin'; previous: string; content: string };
  close: undefined;
};
```

| Event | Payload | Fired when |
| --- | --- | --- |
| `change` | `{ content, remote }` | The text changed. `remote` is false for your own edits, undo and redo |
| `presence` | `RemoteCursor[]` | Someone joined, left or moved, or an edit moved their selection |
| `status` | `CollabStatus` | The status changed |
| `error` | `{ message }` | The server sent `collab:error`. If it rejected your in-flight edit, the session then reloads |
| `ready` | `{ content, revision }` | The document loaded: on first join, or when the server sent the whole document after a reconnect |
| `annotations` | `CollabAnnotation[]` | Comments were added, changed, removed, loaded, or moved by an edit |
| `close` | none | `close()` was called (fired once, before the session removes its listeners) |
| `reset` | `{ reason, previous, content }` | The session replaced its document with the server's and the text changed, discarding edits the server never got. `reason` is `'rejected'` after a [rejected edit](#when-the-server-rejects-an-edit), `'rejoin'` after a reconnect the server couldn't replay. `previous` is the local text before, `content` the server's |

### CollabStatus

```ts
type CollabStatus = 'connecting' | 'synced' | 'syncing' | 'offline';
```

See [What a session does](#what-a-session-does).

### EditorAdapter

```ts
interface EditorAdapter {
  getValue(): string;
  setValue(value: string): void;
  applyOperation(op: TextOperation): void;
  getSelection(): CollabSelection;
  attach(onEdit: (op: TextOperation) => void, onSelect: (selection: CollabSelection) => void): void;
  attachHistory?(undo: () => void, redo: () => void): void;
  applyLocal?(op: TextOperation, caret: number): void;
  destroy(): void;
}
```

| Method | Description |
| --- | --- |
| `getValue()` | The editor's text |
| `setValue(value)` | Replace the text (initial load). Not an edit |
| `applyOperation(op)` | Apply a remote operation, keeping the local selection |
| `getSelection()` | The local selection |
| `attach(onEdit, onSelect)` | Register callbacks for local edits and selection changes |
| `attachHistory(undo, redo)` | Optional. Route the editor's undo and redo commands to these |
| `applyLocal(op, caret)` | Optional. Apply an undo or redo and put the caret at `caret`. Needed for `undo: true` |
| `destroy()` | Remove the adapter's listeners |

### TextareaAdapter

```ts
class TextareaAdapter implements EditorAdapter {
  constructor(element: HTMLTextAreaElement | HTMLInputElement);
  readonly element: HTMLTextAreaElement | HTMLInputElement;
  getValue(): string;
  setValue(value: string): void;
  applyOperation(op: TextOperation): void;
  applyLocal(op: TextOperation, caret: number): void;
  attachHistory(undo: () => void, redo: () => void): void;
  getSelection(): CollabSelection;
  attach(onEdit: (op: TextOperation) => void, onSelect: (selection: CollabSelection) => void): void;
  destroy(): void;
}
```

The adapter for textareas and text inputs. Local edits are turned into operations on `input`, but not during IME composition: the edit is sent when composition ends. Selection changes are reported on `select`, `keyup`, `pointerup`, `focus` and `selectionchange`. `applyOperation()` keeps the selection (if the element is focused) and the scroll position. `attachHistory()` handles Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y and the `historyUndo` and `historyRedo` input types.

Events, fired on the element:

| Event | Detail | Fired when |
| --- | --- | --- |
| `collab:apply` | `CollabApplyDetail` | The adapter changed the value itself: `setValue()` (`op: null`), `applyOperation()` (`remote: true`) or `applyLocal()` (`remote: false`) |

### CollabApplyDetail

```ts
interface CollabApplyDetail {
  op: TextOperation | null;
  remote: boolean;
}
```

| Field | Description |
| --- | --- |
| `op` | The operation applied, or null when the whole value was replaced |
| `remote` | True for remote edits and the initial load, false for a local undo or redo |

### CursorOverlay

```ts
class CursorOverlay {
  constructor(textarea: HTMLTextAreaElement | HTMLInputElement);
  update(cursors: RemoteCursor[]): void;
  destroy(): void;
}
```

Draws remote carets, name labels and selections over a textarea. It adds an `aria-hidden` layer to the textarea's parent, and gives the parent `position: relative` if it is statically positioned. It redraws on the next animation frame after `update()`, and when the textarea scrolls, gets input, or the window resizes.

Each cursor's color is `user.color`, or `#7c3aed`; the label is `user.name`, or `Guest`. Positions and colors are set inline; style the rest with these classes:

| Class | Element |
| --- | --- |
| `collab-cursors` | The layer |
| `collab-cursor` | A caret (2px wide) |
| `collab-cursor__label` | The name above a caret |
| `collab-selection` | One line of a selection (at 22% opacity) |

```css
.collab-cursor__label {
  font: 600 11px/1.4 system-ui, sans-serif;
  padding: 0 4px;
  border-radius: 3px 3px 3px 0;
}
```

### caretCoordinates

```ts
function caretCoordinates(textarea: HTMLTextAreaElement | HTMLInputElement, index: number): { top: number; left: number; height: number };
```

Where character `index` lands inside a textarea or input, in px, relative to its border box and ignoring scrolling. `height` is the line height. It measures with a hidden mirror element, so it works for any font and wrapping.

```ts
const { top, left, height } = caretCoordinates(textarea, textarea.selectionStart);
popup.style.top = `${textarea.offsetTop - textarea.scrollTop + top + height}px`;
popup.style.left = `${textarea.offsetLeft - textarea.scrollLeft + left}px`;
```

### rangeRects

```ts
function rangeRects(textarea: HTMLTextAreaElement | HTMLInputElement, from: number, to: number): Array<{ top: number; left: number; width: number; height: number }>;
```

The rectangles covering the text from `from` to `to`, one per visual line, in px, relative to the border box and ignoring scrolling. The ends may be in either order. Empty for an empty range. Use it to highlight comment ranges.

### UndoManager

```ts
class UndoManager {
  constructor(options?: UndoManagerOptions);
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  record(op: TextOperation, before: string, now?: number): void;
  break(): void;
  transform(remote: TextOperation): void;
  undo(current: string): TextOperation | null;
  redo(current: string): TextOperation | null;
  clear(): void;
}
```

Undo and redo for one user in a shared document. It stores the inverse of each local edit and transforms them against remote edits, so undo only ever reverts your own changes, at the right place. `CollabSession` uses one with `undo: true`; use it directly with a custom editor:

```ts
const history = new UndoManager({ groupInterval: 500 });

history.record(op, before);          // after each local edit; `before` is the text it applied to
history.transform(remoteOp);         // after each remote edit
const undo = history.undo(current);  // apply it as a local edit, if not null
if (undo) {
  text = undo.apply(text);
  setCaret(caretAfter(undo));
  sendAsLocalEdit(undo);
}
```

| Member | Description |
| --- | --- |
| `canUndo`, `canRedo` | Whether there is a step to undo or redo |
| `record(op, before, now?)` | Record a local edit applied to `before`. `now` (default `Date.now()`) is for grouping. Clears the redo stack |
| `break()` | End the current group, so the next edit is a new step. Call it when the caret moves away |
| `transform(remote)` | Rebase both stacks onto someone else's edit. Steps that no longer change anything are dropped |
| `undo(current)` | Pop the last step and return the operation that undoes it on `current`, or null |
| `redo(current)` | Pop the last undone step and return the operation that redoes it, or null |
| `clear()` | Forget everything, for example after the whole text was replaced |

Edits are grouped into one step when they are all single insertions (or all single deletions), less than `groupInterval` ms apart, with no new line, and nothing else happened in between.

### UndoManagerOptions

```ts
interface UndoManagerOptions {
  groupInterval?: number;
  limit?: number;
}
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `groupInterval` | `number` | `800` | Edits less than this many ms apart are grouped into one step |
| `limit` | `number` | `200` | Maximum number of undo steps kept; the oldest are dropped |

### caretAfter

```ts
function caretAfter(op: TextOperation): number;
```

Where to put the caret after applying an undo or redo: at the end of the operation's last insertion, or where its last deletion was. 0 if it has neither.

### transformRange

```ts
function transformRange<R extends TextRange>(range: R, op: TextOperation): R;
```

Map a range through an operation, keeping its other fields. Text inserted exactly at either end stays outside. If the range's text is deleted, it collapses to `from === to`. A collapsed range stays collapsed.

```ts
let comment = { id: 'c1', from: 6, to: 11 };                   // 'world' in 'Hello world'
comment = transformRange(comment, TextOperation.fromDiff('Hello world', 'Hello, wide world'));
// { id: 'c1', from: 12, to: 17 }
```

### mapRange

```ts
function mapRange<R extends TextRange>(range: R, map: (index: number, stickLeft: boolean) => number): R;
```

Like `transformRange()`, with any position mapping. `map` is called with `stickLeft: true` for the end (and for a collapsed range), `false` for the start. For example, `(i, stickLeft) => otClient.transformIndex(i, stickLeft)` maps a server range to the local document.

### TextRange

```ts
interface TextRange {
  from: number;
  to: number;
}
```

A range of character offsets: `from` inclusive, `to` exclusive.

### TextOperation

```ts
class TextOperation {
  readonly ops: OpComponent[];
  baseLength: number;
  targetLength: number;
  retain(n: number): this;
  insert(text: string): this;
  delete(n: number): this;
  isNoop(): boolean;
  apply(doc: string): string;
  invert(doc: string): TextOperation;
  compose(next: TextOperation): TextOperation;
  transformIndex(index: number, stickLeft?: boolean): number;
  equals(other: TextOperation): boolean;
  toJSON(): OpComponent[];
  toString(): string;
  static transform(a: TextOperation, b: TextOperation): [TextOperation, TextOperation];
  static fromDiff(before: string, after: string): TextOperation;
  static fromJSON(ops: unknown): TextOperation;
}
```

An edit to a plain-text document: a list of components that walks the whole document from start to end. Lengths and positions count UTF-16 code units.

| Member | Description |
| --- | --- |
| `ops` | The components. Adjacent components of the same kind are merged, and an insert always comes before a delete at the same place |
| `baseLength` | Length of the document the operation applies to |
| `targetLength` | Length of the document after applying it |
| `retain(n)` | Keep `n` characters. Throws if `n` is negative; `0` does nothing |
| `insert(text)` | Insert `text` |
| `delete(n)` | Delete `n` characters (the sign of `n` is ignored) |
| `isNoop()` | Whether it changes nothing |
| `apply(doc)` | Apply to a string. Throws if `doc.length` isn't `baseLength` |
| `invert(doc)` | The operation that undoes this one. `doc` is the text before this operation |
| `compose(next)` | One operation with the effect of this one followed by `next`. Throws if `next.baseLength` isn't `targetLength` |
| `transformIndex(index, stickLeft?)` | Map a position through the operation. An insert exactly at the position pushes it forward unless `stickLeft` is true (default `false`); use `true` for your own caret |
| `equals(other)` | Whether both have the same components and lengths |
| `toJSON()` | The components, for sending over the wire |
| `toString()` | Readable form, such as `retain 5, insert ",", retain 6` |
| `TextOperation.transform(a, b)` | For two concurrent operations on the same document, returns `[a', b']` such that applying `a` then `b'` gives the same text as `b` then `a'`. When both insert at the same place, `a`'s text goes first. Throws if the base lengths differ |
| `TextOperation.fromDiff(before, after)` | An operation turning `before` into `after`, as one changed region (common prefix and suffix kept) |
| `TextOperation.fromJSON(ops)` | Build from JSON components. Throws on anything but strings and integers |

### OpComponent

```ts
type OpComponent = number | string;
```

A positive number retains that many characters, a string inserts it, and a negative number deletes that many.

### OTClient

```ts
class OTClient {
  constructor(revision: number, callbacks: OTClientCallbacks);
  revision: number;
  readonly state: OTClientState;
  applyClient(operation: TextOperation): void;
  applyServer(operation: TextOperation): void;
  serverAck(): void;
  resend(): void;
  transformIndex(index: number, stickLeft?: boolean): number;
}
```

The client half of the OT protocol for one document. At most one operation is in flight; edits made meanwhile are composed into a buffer, which is sent when the ack arrives.

| Member | Description |
| --- | --- |
| `revision` | The last server revision seen. Goes up by one for each server operation and each ack |
| `state` | `synchronized`, `awaiting` or `buffering` |
| `applyClient(op)` | The user edited the document (already applied locally). Sends it, or buffers it. No-ops are ignored |
| `applyServer(op)` | Someone else's operation arrived. Transforms it against the in-flight and buffered operations, then calls `callbacks.apply` with the result |
| `serverAck()` | The in-flight operation was applied. Sends the buffer next, if any. Throws if nothing is in flight |
| `resend()` | Send the in-flight operation again, after a reconnect |
| `transformIndex(index, stickLeft?)` | Map a position in the server's document to the local document |

### OTClientState

```ts
type OTClientState = 'synchronized' | 'awaiting' | 'buffering';
```

`synchronized`: nothing in flight. `awaiting`: one operation sent and not yet acknowledged. `buffering`: one in flight, and more local edits waiting behind it.

### OTClientCallbacks

```ts
interface OTClientCallbacks {
  send(revision: number, operation: TextOperation): void;
  apply(operation: TextOperation): void;
}
```

| Callback | Description |
| --- | --- |
| `send(revision, operation)` | Send an operation, made against `revision`, to the server |
| `apply(operation)` | Apply a transformed remote operation to the local document |

### OTDocumentServer

```ts
class OTDocumentServer {
  constructor(document?: string);
  document: string;
  readonly operations: TextOperation[];
  readonly opIds: Array<string | undefined>;
  readonly annotations: Map<string, CollabAnnotation>;
  readonly revision: number;
  receive(revision: number, operation: TextOperation, opId?: string): TextOperation;
  rebaseRange(from: number, to: number, revision: number): { from: number; to: number };
  annotate(payload: AnnotatePayload, user?: CollabUser): CollabAnnotation | null;
}
```

One document on the server: its text, its full history and its comments.

| Member | Description |
| --- | --- |
| `document` | The current text (initially `''`) |
| `operations` | Every applied operation; `operations[n]` turned revision `n` into `n + 1` |
| `opIds` | The client `opId` of each operation, parallel to `operations` |
| `annotations` | Comments by id, kept anchored as operations arrive |
| `revision` | The number of operations applied |
| `receive(revision, op, opId?)` | Transform an operation made at `revision` against everything since, apply it and record it. Returns the applied operation, to broadcast. Throws on an invalid revision or a length mismatch |
| `rebaseRange(from, to, revision)` | Map a range made at `revision` to the current text, clamped to its length |
| `annotate(payload, user?)` | Add, update or remove a comment, with its range rebased from `payload.revision`. `user`, if given, becomes the author of a new comment. Returns the stored comment (or the removed one), or null if the request is invalid |

`annotate()` rejects: ids that aren't strings of 1 to 100 characters, adding an id that exists, adding past 500 comments, ranges with `from > to`, and updating or removing an id that doesn't exist. Bodies are cut to 4000 characters and replies to 200.

### CollabServer

```ts
class CollabServer {
  constructor(send: (clientId: string, message: CollabMessage) => void, loadDocument?: (docId: string) => string);
  document(docId: string): OTDocumentServer;
  handle(clientId: string, message: CollabMessage): void;
  disconnect(clientId: string): void;
}
```

The reference server for the `collab:*` protocol. See [Running the server](#running-the-server).

| Member | Description |
| --- | --- |
| `send` | Delivers a message to one client |
| `loadDocument` | Returns the initial text of a document the first time it is opened. Default: `''` |
| `document(docId)` | The document, created (with `loadDocument`) if needed |
| `handle(clientId, message)` | Process one message from a client. The document id is the channel without its `doc:` prefix; messages without a channel are ignored. Clients must `collab:join` before their other messages are accepted. An operation without a payload or with a non-integer revision, and an annotation without a payload, get a `collab:error` |
| `disconnect(clientId)` | The client went away: it leaves every document, and the others get `collab:leave` |

### CollabUser

```ts
interface CollabUser {
  id?: string;
  name: string;
  color?: string;
}
```

| Field | Description |
| --- | --- |
| `id` | Your app's user id |
| `name` | Display name, for cursor labels and avatars |
| `color` | CSS color for this user's cursor and selection |

### CollabSelection

```ts
interface CollabSelection {
  anchor: number;
  head: number;
}
```

A selection as character offsets. `head` is where the caret is, and may be before `anchor`. `anchor === head` is a plain caret.

### RemoteCursor

```ts
interface RemoteCursor {
  clientId: string;
  user?: CollabUser;
  selection?: CollabSelection;
}
```

Another collaborator, with their selection in local positions.

### CollabAnnotation

```ts
interface CollabAnnotation {
  id: string;
  from: number;
  to: number;
  body: string;
  user?: CollabUser;
  resolved?: boolean;
  createdAt?: number;
  replies?: Array<{ body: string; user?: CollabUser; createdAt?: number }>;
}
```

| Field | Description |
| --- | --- |
| `id` | Unique id |
| `from`, `to` | The range. Equal once the text is deleted |
| `body` | Comment text |
| `user` | Author |
| `resolved` | Whether the thread is resolved. New comments start unresolved |
| `createdAt` | Milliseconds since the epoch |
| `replies` | Replies, each with `body`, `user?` and `createdAt?` |

### AnnotatePayload

```ts
interface AnnotatePayload {
  action: 'add' | 'update' | 'remove';
  annotation: Partial<CollabAnnotation> & { id: string };
  revision?: number;
}
```

The `collab:annotate` payload, in both directions. Positions are at `revision`; the reference server uses its current revision if it's missing.

### PresencePayload

```ts
interface PresencePayload {
  clientId?: string;
  user?: CollabUser;
  selection?: CollabSelection;
  revision?: number;
}
```

The `collab:presence` payload. Clients send `selection` and `user`; the server adds `clientId` and `revision` when relaying.

### CollabMessage

```ts
type CollabMessage<K extends CollabMessageType = CollabMessageType> = {
  [T in K]: { type: T; channel: string; payload?: CollabPayloads[T] };
}[K];
```

A protocol message. `channel` is `doc:<docId>`. It's a union over the message types, so checking `type` narrows `payload`:

```ts
function onMessage(message: CollabMessage) {
  if (message.type === 'collab:op') applyRemote(message.payload?.op ?? []); // payload: CollabOpPayload | undefined
}
```

`CollabMessage<'collab:init'>` is one kind only.

### CollabPayloads

```ts
interface CollabPayloads {
  'collab:join': CollabJoinPayload;
  'collab:init': CollabInitPayload;
  'collab:op': CollabOpPayload;
  'collab:ack': CollabAckPayload;
  'collab:presence': PresencePayload;
  'collab:leave': CollabLeavePayload;
  'collab:annotate': AnnotatePayload;
  'collab:error': CollabErrorPayload;
}
```

The payload of each message type. See [The wire protocol](#the-wire-protocol) for who sends what.

### CollabJoinPayload

```ts
interface CollabJoinPayload {
  user?: CollabUser;
  revision?: number;
}
```

`user` is who is joining. `revision` is the last revision the client saw; it's absent on a first join and on a reload.

### CollabInitPayload

```ts
interface CollabInitPayload {
  content: string;
  revision: number;
  clientId: string;
  peers?: RemoteCursor[];
  since?: number | null;
  missed?: Array<{ op: OpComponent[]; opId?: string }>;
  annotations?: CollabAnnotation[];
}
```

The reply to `collab:join`. The fields are described under [Server to client](#server-to-client).

### CollabOpPayload

```ts
interface CollabOpPayload {
  op: OpComponent[];
  revision: number;
  opId?: string;
  clientId?: string;
}
```

From a client: an operation made at `revision`, with the client's `opId`. From the server: the operation as applied, the `revision` it produced, and the author's `clientId`.

### CollabAckPayload

```ts
interface CollabAckPayload {
  revision: number;
  opId?: string;
}
```

The sender's operation `opId` was applied and produced `revision`.

### CollabLeavePayload

```ts
interface CollabLeavePayload {
  clientId?: string;
}
```

Clients send `collab:leave` without a payload; the server names who left.

### CollabErrorPayload

```ts
interface CollabErrorPayload {
  message: string;
  opId?: string;
}
```

What went wrong, and the rejected operation's id if it was an operation.

### CollabMessageType

```ts
type CollabMessageType =
  | 'collab:join'
  | 'collab:init'
  | 'collab:op'
  | 'collab:ack'
  | 'collab:presence'
  | 'collab:leave'
  | 'collab:annotate'
  | 'collab:error';
```

See [The wire protocol](#the-wire-protocol).
