# Real-time

Arethesis can keep the page up to date with pushes from your server. Three transports are built in: Server-Sent Events, a plain WebSocket, and Azure Web PubSub. SSE and Azure Web PubSub can write straight into the store, so anything bound to the changed objects updates by itself. The WebSocket gives you channels, presence and an offline queue, and it carries [collaborative editing](collaboration.md).

You turn each one on with an option to `app.init()`:

```ts
import { getArethesis } from 'arethesis';

const app = getArethesis();
await app.init({
  http: { baseUrl: '/api' },
  sse: { url: '/events' },                                  // app.sse
  websocket: { url: 'wss://api.example.com/ws' },           // app.ws
  azurePubSub: { negotiateUrl: '/pubsub/negotiate' },       // app.azurePubSub
});
```

With `import 'arethesis'` the transports are always available. With the lean `arethesis/core`, add `import 'arethesis/realtime'` first, or `init()` throws and tells you which import is missing.

## Choosing a transport

| Transport | Direction | Updates the store | Good for |
| --- | --- | --- | --- |
| SSE | Server to client | Yes, always | Cache invalidation and live data on mostly-read pages |
| WebSocket | Both ways | No, you do it in a subscriber | Chat, presence, custom protocols, collaborative editing |
| Azure Web PubSub | Both ways, through groups | Optional, server messages only | Apps already on Azure, fan-out to many clients |

You can use more than one at a time.

## Server-Sent Events

```ts
await app.init({ sse: { url: '/events' } }); // resolved against http.baseUrl
```

`app.sse` opens an `EventSource` at the end of `init()`. Every message's `data` is parsed as JSON; if it isn't JSON, you get the raw string.

### Built-in events

Three events change the store. The server can send them as named SSE events:

```
event: invalidate
data: {"type":"Person","id":42}

event: delete
data: {"type":"Person","id":43}

event: upsert
data: {"type":"Person","data":{"id":44,"name":"Carol"}}
```

Or as plain `message` events, with an `action` (or `event`) field naming the event:

```
data: {"action":"invalidate","type":"Person","ids":[42,43]}
```

| Event | Payload | Effect |
| --- | --- | --- |
| `invalidate` | `{ type, id?, ids? }` | Marks the objects stale (`ids` wins over `id`). With neither, marks every object of the type stale. Either way, every list view of the type is marked stale. Bound components and on-screen list views refetch |
| `delete` | `{ type, id }` | Removes the id from every list view of the type, then deletes the object |
| `upsert` | `{ type, id?, data }` | Merges `data` (an object) into the stored object, with `source: 'sse'`. Without `id`, the id is read from `data` using the type's id field |

A payload without a string `type` changes nothing. A `delete` without an `id`, or an `upsert` whose `data` isn't an object, changes nothing. List views refetch only if something is subscribed to them, so a list that's not on screen just waits until it's next shown.

### Your own events

Listen for any other named event with `on()`. It returns an unsubscribe function. Name the data's shape with a type argument; without one, it is a `JsonValue`, which you narrow yourself.

```ts
interface Notification {
  text: string;
}

const off = app.sse.on<Notification>('notification', (data, event) => {
  showToast(data.text);
});
```

The handler gets the parsed data and the original `MessageEvent`. If the data isn't JSON, it gets the raw string. The type argument is what you expect the server to send; it isn't checked at run time. You can also listen for the built-in names (`invalidate`, `delete`, `upsert`), for `ping`, and for `message`, which receives every unnamed message. For an unnamed message with an `action` field, handlers for that action run too, so `on('notification', …)` also catches `data: {"action":"notification",…}`.

### Resuming after a reconnect

If your server sets an `id:` on events, the manager remembers the last one and sends it back as `?lastEventId=` when it reconnects, so the server can replay what was missed. Change the parameter name with `lastEventIdParam`, or pass `false` to leave it out.

```
id: 1042
event: upsert
data: {"type":"Order","data":{"id":7,"status":"shipped"}}
```

### A minimal SSE endpoint

Any server that streams `text/event-stream` works. In Node:

```ts
import { createServer } from 'node:http';

const clients = new Set<import('node:http').ServerResponse>();

createServer((req, res) => {
  if (!req.url?.startsWith('/api/events')) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  clients.add(res);
  req.on('close', () => clients.delete(res));
}).listen(3000);

export function broadcast(event: string, data: object): void {
  for (const res of clients) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// After saving a person:
broadcast('invalidate', { type: 'Person', id: 42 });
```

## WebSockets

```ts
import type { WebSocketMessage } from 'arethesis';

interface Chat {
  text: string;
}

await app.init({ websocket: { url: 'wss://api.example.com/ws' } });

const off = app.ws.subscribe<WebSocketMessage<Chat>>('room:1', message => console.log(message.payload?.text));
app.ws.send<Chat>({ type: 'chat', channel: 'room:1', payload: { text: 'Hi' } });
app.ws.sendPresence('room:1', { typing: true });
```

Without a type argument, messages are `WebSocketMessage`, whose `payload` is a `JsonValue`. The type argument of `subscribe()` is what you expect the server to send on that channel; it isn't checked at run time.

The WebSocket URL is used as is. Unlike the SSE URL, it is not resolved against `http.baseUrl`.

### Message format

Every message is a JSON object with a string `type`, and optionally a `channel` and a `payload`. Extra fields are allowed and passed through.

```json
{ "type": "chat", "channel": "room:1", "payload": { "text": "Hi" } }
```

Incoming messages are delivered to the subscribers of their `channel`, and to subscribers of `'*'`, which receive everything. Messages that aren't JSON objects, have no string `type`, have a `channel` that isn't a string, or have the type `ping` or `pong` are dropped.

### What your server should handle

| Client sends | When | Your server should |
| --- | --- | --- |
| `{ type: 'subscribe', channel }` | The first subscriber to a channel, and again for every channel after a reconnect | Start sending that channel's messages to this socket |
| `{ type: 'unsubscribe', channel }` | The last subscriber to a channel unsubscribes | Stop sending them |
| `{ type: 'ping' }` | Every `pingInterval` ms (30 s by default) | Ignore it, or reply `{ type: 'pong' }` (the client drops pongs) |
| `{ type: 'presence', channel, payload }` | You call `sendPresence()` | Relay it to the channel, usually |

`'*'` is local only: subscribing to it sends nothing.

### Offline queue

`send()` while the socket isn't open queues the message. On open, the manager re-subscribes every channel, then sends the queue in order. The queue holds `maxQueue` messages (1000 by default); past that, the oldest are dropped.

### Updating the store from WebSocket messages

The WebSocket manager doesn't touch the store. Do it in a subscriber:

```ts
interface OrderEvent {
  action: 'upsert' | 'delete' | 'invalidate';
  id: string;
  data?: Order; // your own interface for an order
}

app.ws.subscribe<WebSocketMessage<OrderEvent>>('orders', message => {
  if (!message.payload) return;
  const { action, id, data } = message.payload;
  if (action === 'upsert' && data) app.store.upsert('Order', id, data);
  if (action === 'delete') app.store.delete('Order', id);
  if (action === 'invalidate') app.store.invalidate('Order', id);
});
```

### Reacting to (re)connection

`onOpen()` runs every time the socket opens, the first time and after each reconnect. Use it to re-send state the server forgot:

```ts
app.ws.onOpen(() => app.ws.sendPresence('room:1', { online: true }));
```

## Azure Web PubSub

```ts
await app.init({
  azurePubSub: {
    negotiateUrl: '/pubsub/negotiate', // resolved against http.baseUrl
    autoJoinGroups: ['announcements'],
    enableCacheInvalidation: true,
  },
});

app.azurePubSub.subscribe<{ text: string }>('announcements', msg => console.log(msg.payload.text));
await app.azurePubSub.sendToGroup('announcements', { text: 'Deploying…' });
```

The manager speaks Azure's `json.webpubsub.azure.v1` subprotocol. Groups play the role of channels.

### The negotiate endpoint

Before each connection attempt, the manager sends a `POST` to `negotiateUrl` with `credentials: 'include'` and, if there is a token, `Authorization: Bearer <token>`. Your backend answers with one of:

| Response | Meaning |
| --- | --- |
| `{ "url": "wss://….webpubsub.azure.com/client/hubs/chat?access_token=…" }` | The full client URL. Used as is |
| `{ "token": "…" }` | A client access token. Needs the `endpoint` option; the manager connects to `endpoint` with `?access_token=<token>` appended |

A non-2xx response, a response with neither, or a URL the socket can't be created with counts as a failed attempt and is retried with backoff. With the `@azure/web-pubsub` SDK, the backend can return the SDK's client access URL:

```ts
// On your server, with Express
import express from 'express';
import { WebPubSubServiceClient } from '@azure/web-pubsub';

const server = express();
const service = new WebPubSubServiceClient(process.env.WEBPUBSUB_CONNECTION_STRING!, 'app');

server.post('/api/pubsub/negotiate', requireUser, async (req, res) => {
  const { url } = await service.getClientAccessToken({
    userId: req.user.id,
    roles: ['webpubsub.joinLeaveGroup', 'webpubsub.sendToGroup'],
  });
  res.json({ url });
});
```

### Groups

`subscribe(group, callback)` joins the group if needed and returns an unsubscribe function. When the last subscriber of a group unsubscribes, the manager leaves it. Subscribe to `'*'` to receive every message, including ones the server sends straight to this connection, which have no group.

You can also join and leave without subscribing, with `joinGroup()` and `leaveGroup()`. Groups in `autoJoinGroups`, groups with subscribers and groups you joined are all rejoined after every reconnect.

Each message your callback receives looks like this:

```ts
{
  type: 'message',
  group: 'announcements',   // also as `channel`
  from: 'server',           // or 'group' if another client sent it
  fromUserId: 'u-17',       // for group messages
  dataType: 'json',
  payload: { text: 'Deploying…' },
}
```

`payload` is a `JsonValue` unless you pass a type argument to `subscribe()`, and `null` when the message has no data.

### Sending and acks

`sendToGroup()`, `sendEvent()`, `joinGroup()` and `leaveGroup()` return promises that resolve when Azure acknowledges the request, and reject if Azure reports an error, if no ack arrives within `ackTimeout` ms (15 s by default), or if the connection closes first. A `Duplicate` error counts as success.

While disconnected, `sendToGroup()` and `sendEvent()` queue the message and resolve at once; the queue is sent when the connection comes back. `joinGroup()` and `leaveGroup()` resolve at once too and take effect on reconnect.

Pass `{ noEcho: true }` to `sendToGroup()` so the message isn't delivered back to you. `sendEvent(name, data)` sends a custom event to your hub's event handler instead of to a group.

### Cache invalidation

With `enableCacheInvalidation`, messages whose payload is `{ action, type, id?, ids?, data? }` are applied to the store, the same way as the [SSE built-in events](#built-in-events):

| `action` | Fields | Effect |
| --- | --- | --- |
| `invalidate` | `type`, `id?`, `ids?` | Marks the objects stale (`ids` wins over `id`), or every object of the type with neither, and marks the type's list views stale |
| `delete` | `type`, `id` | Removes the id from every list view of the type, then deletes the object |
| `upsert` | `type`, `id?`, `data` | Merges `data` (an object) into the store with `source: 'azure-pubsub'`; without `id`, it is read from `data` |

Only messages sent by the server (`from: 'server'`) are applied. Messages that another client sent to a group are ignored, so peers can't tamper with your cache. Applied messages are still delivered to subscribers.

On the backend, send them with the service SDK:

```ts
await service.group('orders').sendToAll({ action: 'upsert', type: 'Order', data: order });
```

### Connection and user ids

`getConnectionId()` and `getUserId()` return what Azure reported in its `connected` event, or null while disconnected. `isConnected` is true only once that event has arrived, not as soon as the socket opens.

## Connection status and reconnects

Every manager has a `status` and an `onStatusChange()` listener, which returns an unsubscribe function:

```ts
app.sse.onStatusChange(status => {
  banner.hidden = status === 'open';
  banner.textContent = status === 'reconnecting' ? 'Reconnecting…' : 'Offline';
});
```

| Status | Meaning |
| --- | --- |
| `idle` | Not started, or between a failure and scheduling the next attempt |
| `connecting` | Fetching a token (or negotiating) and opening the connection |
| `open` | Connected. For Azure, after the `connected` event |
| `reconnecting` | Waiting for the next attempt |
| `closed` | `disconnect()` was called, the server closed the socket normally (code 1000), or the manager gave up |

The managers handle reconnection themselves, SSE included (the manager closes the `EventSource` on error instead of letting the browser retry), so each attempt gets a fresh token. The delay before attempt `n` (counting from 0) is `baseDelay × 2^n`, capped at `maxDelay`, plus a random extra of up to `jitter` times that, still capped at `maxDelay`. With the defaults: about 1 s, 2 s, 4 s, 8 s, 16 s, then 30 s. A successful connection resets the count.

These options apply to all three transports:

```ts
await app.init({
  websocket: {
    url: 'wss://api.example.com/ws',
    baseDelay: 500,
    maxDelay: 10_000,
    maxReconnectAttempts: 20, // then status becomes 'closed'
  },
});
```

WebSocket and Azure sockets that close with code 1000 (a normal close) are not reconnected.

## Authentication

When you configure `auth`, `app.init()` gives each manager a token provider. Before every connection attempt it calls `auth.ensureValidToken()`, which refreshes an expiring token first.

| Transport | How the token is sent |
| --- | --- |
| SSE | `?token=<token>` on the stream URL (`EventSource` can't send headers). Rename with `tokenParam`, or `false` to turn off |
| WebSocket | `?token=<token>` on the socket URL. Same `tokenParam` option |
| Azure Web PubSub | `Authorization: Bearer <token>` on the negotiate request |

The token is only sent to trusted origins: the page's origin, the origin of `http.baseUrl`, and `http.trustedOrigins`. For a `ws://` or `wss://` URL the check uses the matching `http://` or `https://` origin. To any other URL, no token is sent. See [HTTP](http.md) and [security](security.md).

Since a token in a query string can end up in server logs, keep tokens short-lived, or authenticate the stream with a cookie instead (`withCredentials: true`, `tokenParam: false`).

## Connecting yourself

By default, `init()` connects every configured transport at the end. Pass `autoConnect: false` to connect later, for example after the user signs in:

```ts
await app.init({ auth, sse: { url: '/events' }, autoConnect: false });

await signIn();
app.connect();     // connects sse, ws and azurePubSub
// …
app.disconnect();  // closes them all and stops reconnecting
```

Each manager also has its own `connect()` and `disconnect()`. `connect()` is safe to call while already connected or connecting.

You can create managers without `init()` too, from `arethesis/realtime`. A standalone `SSEManager` or `AzurePubSubManager` only updates a store you hand it with `connectStore()`:

```ts
import { SSEManager } from 'arethesis/realtime';

const feed = new SSEManager({ url: 'https://feeds.example.com/prices', reconnect: true });
feed.on<{ symbol: string; price: number }>('price', data => renderTicker(data.symbol, data.price));
await feed.connect();
```

## Collaborative editing

Shared documents with live cursors, per-user undo and comments run over the WebSocket. See [Collaborative editing](collaboration.md).

## API reference

Everything here is exported from `arethesis/realtime` and from `arethesis`. The types are type-only exports. `JsonValue` and `JsonObject`, used as defaults below, are exported from `arethesis/core` and `arethesis`.

### SSEManager

```ts
class SSEManager {
  constructor(config: SSEConfig);
  readonly config: SSEConfig;
  readonly status: ConnectionStatus;
  readonly isConnected: boolean;
  connectStore(store: ObjectStore, listViews?: ListViewRegistry): void;
  setTokenProvider(getter: () => Promise<string | null> | string | null): void;
  onStatusChange(handler: (status: ConnectionStatus) => void): () => void;
  on<T = JsonValue>(event: string, handler: (data: T, event: MessageEvent<string>) => void): () => void;
  connect(): Promise<void>;
  disconnect(): void;
}
```

Server-Sent Events client. `app.init({ sse })` creates it as `app.sse`, with the URL resolved against `http.baseUrl`.

| Member | Description |
| --- | --- |
| `config` | The configuration it was created with |
| `status` | Current `ConnectionStatus` |
| `isConnected` | Whether `status` is `'open'` |
| `connectStore(store, listViews?)` | Apply the built-in events to this store and these list views. Without a store, built-in events only reach `on()` handlers |
| `setTokenProvider(getter)` | Called before every attempt; its result is sent as the `tokenParam` query parameter. Return null for none |
| `onStatusChange(handler)` | Listen for status changes. Returns an unsubscribe function |
| `on<T>(event, handler)` | Listen for a named event, a built-in one, `ping`, or `message`. `T` is the data's shape (default `JsonValue`). Returns an unsubscribe function |
| `connect()` | Open the stream. Does nothing if already open or connecting |
| `disconnect()` | Close the stream, cancel any pending reconnect, and set the status to `'closed'` |

### WebSocketManager

```ts
class WebSocketManager {
  constructor(config: WebSocketConfig);
  readonly config: WebSocketConfig;
  readonly status: ConnectionStatus;
  readonly isConnected: boolean;
  setTokenProvider(getter: () => Promise<string | null> | string | null): void;
  onStatusChange(handler: (status: ConnectionStatus) => void): () => void;
  onOpen(handler: () => void): () => void;
  connect(): Promise<void>;
  subscribe<M extends MessageEnvelope = WebSocketMessage>(channel: string, callback: ChannelCallback<M>): () => void;
  send<P = JsonValue>(message: WebSocketMessage<P>): void;
  sendPresence<P = JsonObject>(channel: string, payload: P): void;
  disconnect(): void;
}
```

WebSocket client with channels, an offline queue, keep-alive pings and reconnects. `app.init({ websocket })` creates it as `app.ws`.

| Member | Description |
| --- | --- |
| `config` | The configuration, with the `pingInterval` and `maxQueue` defaults filled in |
| `status` | Current `ConnectionStatus` |
| `isConnected` | Whether the socket is open (`readyState === 1`) |
| `setTokenProvider(getter)` | Called before every attempt; its result is sent as the `tokenParam` query parameter |
| `onStatusChange(handler)` | Listen for status changes. Returns an unsubscribe function |
| `onOpen(handler)` | Run `handler` every time the socket opens, after channels are re-subscribed and the queue is flushed. Returns an unsubscribe function |
| `connect()` | Open the socket. Does nothing if already open or connecting |
| `subscribe<M>(channel, callback)` | Receive messages for a channel, or `'*'` for all. `M` is the messages' shape (default `WebSocketMessage`); subscribing the same callback twice has no effect. The first subscriber sends `subscribe`; the last unsubscribe sends `unsubscribe`. Returns an unsubscribe function |
| `send<P>(message)` | Send now, or queue until connected. `P` is the payload's shape. The message is serialized when you call `send()`, so later changes to the object aren't sent |
| `sendPresence(channel, payload)` | Shorthand for `send({ type: 'presence', channel, payload })` |
| `disconnect()` | Close with code 1000, cancel any pending reconnect, and set the status to `'closed'`. The queue is kept |

### AzurePubSubManager

```ts
class AzurePubSubManager {
  constructor(config: AzurePubSubConfig);
  readonly config: AzurePubSubConfig;
  readonly status: ConnectionStatus;
  readonly isConnected: boolean;
  connectStore(store: ObjectStore, listViews?: ListViewRegistry): void;
  setTokenProvider(getter: () => Promise<string | null> | string | null): void;
  onStatusChange(handler: (status: ConnectionStatus) => void): () => void;
  getConnectionId(): string | null;
  getUserId(): string | null;
  connect(): Promise<void>;
  subscribe<T = JsonValue>(group: string, callback: ChannelCallback<AzurePubSubMessage<T>>): () => void;
  joinGroup(group: string): Promise<void>;
  leaveGroup(group: string): Promise<void>;
  sendToGroup<T = JsonValue>(group: string, data: T, options?: { noEcho?: boolean }): Promise<void>;
  sendEvent<T = JsonValue>(event: string, data: T): Promise<void>;
  disconnect(): void;
}
```

Azure Web PubSub client. `app.init({ azurePubSub })` creates it as `app.azurePubSub`, with `negotiateUrl` resolved against `http.baseUrl` and `fetch` defaulting to `http.fetch`.

| Member | Description |
| --- | --- |
| `config` | The configuration, with the `ackTimeout` and `autoJoinGroups` defaults filled in |
| `status` | Current `ConnectionStatus` |
| `isConnected` | Whether the socket is open and Azure has sent its `connected` event |
| `connectStore(store, listViews?)` | Where to apply cache messages (with `enableCacheInvalidation`) |
| `setTokenProvider(getter)` | Called before every negotiate request; its result is sent as a bearer token |
| `onStatusChange(handler)` | Listen for status changes. Returns an unsubscribe function |
| `getConnectionId()` | Azure's connection id, or null while disconnected |
| `getUserId()` | The user id Azure reports for this connection, or null |
| `connect()` | Negotiate and open the socket. Does nothing if already open or connecting |
| `subscribe<T>(group, callback)` | Receive a group's messages (`T` is the payload's shape) (joining it if needed), or `'*'` for all. Returns an unsubscribe function, which leaves the group after its last subscriber |
| `joinGroup(group)` | Join a group. Concurrent calls share one request. Resolves when acknowledged |
| `leaveGroup(group)` | Leave a joined group. Resolves when acknowledged |
| `sendToGroup(group, data, options?)` | Send JSON to a group. `noEcho` (default `false`) keeps it from coming back to you |
| `sendEvent(event, data)` | Send a JSON event to your hub's event handler |
| `disconnect()` | Close with code 1000, reject pending acks, cancel any pending reconnect, and set the status to `'closed'` |

### ReconnectOptions

```ts
interface ReconnectOptions {
  reconnect?: boolean;
  maxReconnectAttempts?: number;
  baseDelay?: number;
  maxDelay?: number;
  jitter?: number;
}
```

Shared by `SSEConfig`, `WebSocketConfig` and `AzurePubSubConfig`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `reconnect` | `boolean` | `true` | Reconnect after an unexpected close or a failed attempt |
| `maxReconnectAttempts` | `number` | `Infinity` | Consecutive failures before giving up (status `'closed'`) |
| `baseDelay` | `number` | `1000` | First delay in ms; doubles with each failure |
| `maxDelay` | `number` | `30000` | Upper bound for the delay, in ms |
| `jitter` | `number` | `0.3` | Random extra delay, as a fraction of the delay (0 to 1) |

### SSEConfig

```ts
interface SSEConfig extends ReconnectOptions {
  url: string;
  withCredentials?: boolean;
  tokenParam?: string | false;
  lastEventIdParam?: string | false;
  eventSourceFactory?: (url: string, init: EventSourceInit) => EventSource;
}
```

The `sse` option of `app.init()`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | (required) | Stream URL. `init()` resolves it against `http.baseUrl` |
| `withCredentials` | `boolean` | `false` | Send cookies with a cross-origin stream |
| `tokenParam` | `string \| false` | `'token'` | Query parameter for the access token; `false` to never send it |
| `lastEventIdParam` | `string \| false` | `'lastEventId'` | Query parameter for the last event id on reconnect; `false` to leave it out |
| `eventSourceFactory` | `(url, init) => EventSource` | none | Create the `EventSource` yourself (tests, polyfills, mock backends) |

Plus every `ReconnectOptions` field.

### WebSocketConfig

```ts
interface WebSocketConfig extends ReconnectOptions {
  url: string;
  protocols?: string | string[];
  pingInterval?: number;
  tokenParam?: string | false;
  maxQueue?: number;
  socketFactory?: (url: string, protocols?: string | string[]) => WebSocket;
}
```

The `websocket` option of `app.init()`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | (required) | Socket URL. A `ws://` or `wss://` URL is used as is. `init()` resolves a relative one against `http.baseUrl` (or the page) and switches `http`/`https` to `ws`/`wss` |
| `protocols` | `string \| string[]` | none | Subprotocols for the `WebSocket` constructor |
| `pingInterval` | `number` | `30000` | Send `{ type: 'ping' }` this often, in ms; `0` turns pings off |
| `tokenParam` | `string \| false` | `'token'` | Query parameter for the access token; `false` to never send it |
| `maxQueue` | `number` | `1000` | Messages kept while offline; the oldest are dropped beyond this |
| `socketFactory` | `(url, protocols?) => WebSocket` | none | Create the socket yourself (tests, mock backends) |

Plus every `ReconnectOptions` field.

### AzurePubSubConfig

```ts
interface AzurePubSubConfig extends ReconnectOptions {
  negotiateUrl: string;
  endpoint?: string;
  autoJoinGroups?: string[];
  enableCacheInvalidation?: boolean;
  ackTimeout?: number;
  fetch?: typeof fetch;
  socketFactory?: (url: string, protocol: string) => WebSocket;
}
```

The `azurePubSub` option of `app.init()`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `negotiateUrl` | `string` | (required) | Your backend's negotiate endpoint, which returns `{ url }` or `{ token }`. `init()` resolves it against `http.baseUrl` |
| `endpoint` | `string` | none | Azure client endpoint, needed when negotiate returns `{ token }` |
| `autoJoinGroups` | `string[]` | `[]` | Groups to join on every connect |
| `enableCacheInvalidation` | `boolean` | `false` | Apply server-sent `invalidate`, `delete` and `upsert` messages to the store |
| `ackTimeout` | `number` | `15000` | How long to wait for an ack, in ms, before rejecting |
| `fetch` | `typeof fetch` | `http.fetch`, then global `fetch` | `fetch` for the negotiate request |
| `socketFactory` | `(url, protocol) => WebSocket` | none | Create the socket yourself (tests, mock backends) |

Plus every `ReconnectOptions` field.

### ConnectionStatus

```ts
type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';
```

See [Connection status and reconnects](#connection-status-and-reconnects).

### InvalidatePayload

```ts
interface InvalidatePayload {
  type: string;
  id?: string | number;
  ids?: Array<string | number>;
}
```

The SSE `invalidate` payload. `ids` takes precedence over `id`; with neither, the whole type is invalidated.

### DeletePayload

```ts
interface DeletePayload {
  type: string;
  id: string | number;
}
```

The SSE `delete` payload.

### UpsertPayload

```ts
interface UpsertPayload<T = JsonObject> {
  type: string;
  id?: string | number;
  data: T;
}
```

The SSE `upsert` payload. `T` is the object's shape. Without `id`, the id is read from `data` with the type's id field; if that fails too, nothing is stored.

### WebSocketMessage

```ts
interface WebSocketMessage<P = JsonValue> {
  type: string;
  channel?: string;
  payload?: P;
  [key: string]: JsonValue | P | undefined;
}
```

A message on the WebSocket, in either direction. `P` is the payload's shape. Extra fields are JSON values.

### MessageEnvelope

```ts
interface MessageEnvelope {
  type: string;
  channel?: string;
}
```

The fields every message has. A type argument to `WebSocketManager.subscribe()` must include them; `WebSocketMessage<P>` and `CollabMessage` do.

### ChannelCallback

```ts
type ChannelCallback<M = WebSocketMessage> = (message: M) => void;
```

The callback for `WebSocketManager.subscribe()` and, with `M = AzurePubSubMessage`, `AzurePubSubManager.subscribe()`. An exception in one callback is logged and doesn't stop the others.

### AzurePubSubNegotiateResponse

```ts
interface AzurePubSubNegotiateResponse {
  url?: string;
  token?: string;
}
```

What your negotiate endpoint returns. `url` wins if both are present.

### AzurePubSubMessage

```ts
interface AzurePubSubMessage<T = JsonValue> {
  type: 'message';
  group?: string;
  channel?: string;
  from: 'server' | 'group';
  fromUserId?: string;
  dataType?: 'json' | 'text' | 'binary';
  payload: T;
}
```

What `AzurePubSubManager.subscribe()` callbacks receive.

| Field | Description |
| --- | --- |
| `type` | Always `'message'` |
| `group` | The group it was sent to; absent for messages sent to this connection directly |
| `channel` | Same as `group` |
| `from` | `'server'` if your backend sent it, `'group'` if another client did |
| `fromUserId` | The sender's user id, for group messages |
| `dataType` | Format of `payload`, as declared by the sender |
| `payload` | The data: parsed JSON for `json`, a string for `text` and `binary` (base64), `null` if there was none. Typed `T` |
