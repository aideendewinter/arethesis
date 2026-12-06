/**
 * Real-time types: SSE, WebSocket, Azure Web PubSub and collaboration.
 *
 * @module realtime/types
 */

import type { JsonObject, JsonValue } from '../utils/values';
import type { OpComponent } from './ot/text-operation';

/** Connection state shared by all real-time managers. */
export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

/**
 * Reconnect policy shared by SSE, WebSocket and Azure Web PubSub. The delay
 * before attempt `n` (0-based) is `min(baseDelay * 2^n, maxDelay)`, plus up to
 * `jitter` times that at random, capped at `maxDelay`.
 */
export interface ReconnectOptions {
  /** Reconnect automatically after an unexpected close. @default true */
  reconnect?: boolean;
  /** Give up after this many consecutive failures. @default Infinity */
  maxReconnectAttempts?: number;
  /** Delay before the first reconnect attempt, in ms. Doubles with each failure. @default 1000 */
  baseDelay?: number;
  /** Upper bound for the reconnect delay, in ms. @default 30000 */
  maxDelay?: number;
  /** Random extra delay, as a fraction of the delay (0–1). @default 0.3 */
  jitter?: number;
}

/** Options for `SSEManager` (the `sse` option of `app.init()`). */
export interface SSEConfig extends ReconnectOptions {
  /** Stream URL. `app.init()` resolves it against `http.baseUrl`. */
  url: string;
  /** Send cookies with a cross-origin stream (`EventSource`'s `withCredentials`). @default false */
  withCredentials?: boolean;
  /** Query parameter carrying the access token (EventSource can't send headers). @default 'token' */
  tokenParam?: string | false;
  /** Query parameter carrying the last event id on reconnect. @default 'lastEventId' */
  lastEventIdParam?: string | false;
  /** Custom EventSource constructor (tests, polyfills, mock backends). */
  eventSourceFactory?: (url: string, init: EventSourceInit) => EventSource;
}

/** `{ type, id }` invalidates one object; `{ type }` invalidates the whole type. */
export interface InvalidatePayload {
  /** Type name, such as `'Person'`. */
  type: string;
  /** One object to invalidate. */
  id?: string | number;
  /** Several objects to invalidate. Takes precedence over `id`. */
  ids?: Array<string | number>;
}

/** Remove one object from the store and from every list view. */
export interface DeletePayload {
  /** Type name. */
  type: string;
  /** Id of the object to remove. */
  id: string | number;
}

/** Push fresh data straight into the store. `T` is the object's shape. */
export interface UpsertPayload<T = JsonObject> {
  /** Type name. */
  type: string;
  /** Object id. When omitted, it is read from `data` using the type's id field. */
  id?: string | number;
  /** The object's fields, merged into the stored object. */
  data: T;
}

/** Options for `WebSocketManager` (the `websocket` option of `app.init()`). */
export interface WebSocketConfig extends ReconnectOptions {
  /** Socket URL (`ws://` or `wss://`). */
  url: string;
  /** Subprotocols passed to the `WebSocket` constructor. */
  protocols?: string | string[];
  /** Send `{ type: 'ping' }` this often (ms); 0 disables. @default 30000 */
  pingInterval?: number;
  /** Query parameter for the access token. @default 'token' */
  tokenParam?: string | false;
  /** Messages queued while disconnected (oldest dropped beyond this). @default 1000 */
  maxQueue?: number;
  /** Custom WebSocket constructor (tests, mock backends). */
  socketFactory?: (url: string, protocols?: string | string[]) => WebSocket;
}

/**
 * A JSON message on the WebSocket. Extra fields are passed through. `P` is
 * the payload's shape.
 */
export interface WebSocketMessage<P = JsonValue> {
  /** Message type, such as `'chat'` or `'collab:op'`. `ping` and `pong` are never delivered to subscribers. */
  type: string;
  /** Channel the message belongs to. Messages are delivered to that channel's subscribers and to `'*'`. */
  channel?: string;
  /** Message body. */
  payload?: P;
  /** Extra fields. */
  [key: string]: JsonValue | P | undefined;
}

/** The fields every message has, whatever its payload: what `subscribe()` type arguments must include. */
export interface MessageEnvelope {
  /** Message type. */
  type: string;
  /** Channel, if any. */
  channel?: string;
}

/** Callback for messages on a subscribed channel or group. */
export type ChannelCallback<M = WebSocketMessage> = (message: M) => void;

/** Options for `AzurePubSubManager` (the `azurePubSub` option of `app.init()`). */
export interface AzurePubSubConfig extends ReconnectOptions {
  /** Your backend's negotiate endpoint; returns `{ url }` or `{ token }`. */
  negotiateUrl: string;
  /** Azure endpoint, used with a `{ token }` negotiate response. */
  endpoint?: string;
  /** Groups to join on connect. */
  autoJoinGroups?: string[];
  /**
   * Apply `{ action: 'invalidate' | 'delete' | 'upsert', type, id }` messages to
   * the store. Only messages sent by the server are honored, never ones sent
   * to a group by another client. @default false
   */
  enableCacheInvalidation?: boolean;
  /** Ack timeout in ms. @default 15000 */
  ackTimeout?: number;
  /** `fetch` used for the negotiate request. `app.init()` falls back to `http.fetch`, then the global `fetch`. */
  fetch?: typeof fetch;
  /** Custom WebSocket constructor (tests, mock backends). */
  socketFactory?: (url: string, protocol: string) => WebSocket;
}

/** What the negotiate endpoint returns: a full client URL, or a token to append to `endpoint`. */
export interface AzurePubSubNegotiateResponse {
  /** Client access URL, including its token. Used as is. */
  url?: string;
  /** Client access token. Sent as `?access_token=` to `AzurePubSubConfig.endpoint`. */
  token?: string;
}

/** A message delivered to `AzurePubSubManager.subscribe()` callbacks. `T` is the payload's shape. */
export interface AzurePubSubMessage<T = JsonValue> {
  /** Always `'message'`. */
  type: 'message';
  /** Group the message was sent to (absent for messages sent to this connection directly). */
  group?: string;
  /** Alias of `group` for `subscribe()`. */
  channel?: string;
  /** `'server'` for messages your backend sent, `'group'` for ones another client sent to a group. */
  from: 'server' | 'group';
  /** The sending client's user id, for group messages. */
  fromUserId?: string;
  /** Format of `payload` as declared by the sender. */
  dataType?: 'json' | 'text' | 'binary';
  /** Message data: parsed JSON for `json`, a string for `text` (and base64 for `binary`). */
  payload: T;
}

// ── Collaboration ──────────────────────────────────────────────────────────

/** A collaborator, as shown in presence lists and cursor labels. */
export interface CollabUser {
  /** Your app's user id. */
  id?: string;
  /** Display name (cursor labels, avatars). */
  name: string;
  /** CSS color for this user's cursor. */
  color?: string;
}

/** A selection as two character offsets. `anchor === head` is a plain caret. */
export interface CollabSelection {
  /** Where the selection started. */
  anchor: number;
  /** Where the selection ends (the caret). May be before `anchor`. */
  head: number;
}

/** `collab:presence` payload: who a client is and where their selection is. */
export interface PresencePayload {
  /** Sending client's id (set by the server). */
  clientId?: string;
  /** Who the client is. */
  user?: CollabUser;
  /** The client's selection. */
  selection?: CollabSelection;
  /** Server revision the selection refers to (set by the server). */
  revision?: number;
}

/** Message types of the collaboration protocol. */
export type CollabMessageType =
  | 'collab:join'
  | 'collab:init'
  | 'collab:op'
  | 'collab:ack'
  | 'collab:presence'
  | 'collab:leave'
  | 'collab:annotate'
  | 'collab:error';

/** `collab:join` payload: who is joining, and the revision to replay from when rejoining. */
export interface CollabJoinPayload {
  /** Who is joining. */
  user?: CollabUser;
  /** The last revision the client saw. Absent on a first join or a reload. */
  revision?: number;
}

/** `collab:init` payload: the document, sent in reply to `collab:join`. */
export interface CollabInitPayload {
  /** The current text. */
  content: string;
  /** The current revision. */
  revision: number;
  /** The id the server gives this connection. */
  clientId: string;
  /** The other clients in the document. */
  peers?: RemoteCursor[];
  /** The revision `missed` starts from, or null if the server isn't replaying. */
  since?: number | null;
  /** When rejoining: the operations since the client's revision, in order. */
  missed?: Array<{
    /** The operation, as `TextOperation` JSON. */
    op: OpComponent[];
    /** The client op id it was sent with, if any. */
    opId?: string;
  }>;
  /** Every comment, positions at `revision`. */
  annotations?: CollabAnnotation[];
}

/**
 * `collab:op` payload. From a client: an edit made at `revision`. From the
 * server: an edit as applied, with the new `revision` and the author's `clientId`.
 */
export interface CollabOpPayload {
  /** The operation, as `TextOperation` JSON. */
  op: OpComponent[];
  /** From a client: the revision it applies to. From the server: the revision it produced. */
  revision: number;
  /** The client's id for the operation, echoed in the ack. */
  opId?: string;
  /** The author's connection id (from the server). */
  clientId?: string;
}

/** `collab:ack` payload: the sender's operation was applied. */
export interface CollabAckPayload {
  /** The revision the operation produced. */
  revision: number;
  /** The acknowledged operation's id. */
  opId?: string;
}

/** `collab:leave` payload. Clients send none; the server names who left. */
export interface CollabLeavePayload {
  /** The connection that left. */
  clientId?: string;
}

/** `collab:error` payload: an operation or comment was rejected. */
export interface CollabErrorPayload {
  /** What went wrong. */
  message: string;
  /** The rejected operation's id, if it was an operation. */
  opId?: string;
}

/** The payload of each collaboration message type. */
export interface CollabPayloads {
  /** Client to server. */
  'collab:join': CollabJoinPayload;
  /** Server to client. */
  'collab:init': CollabInitPayload;
  /** Both ways. */
  'collab:op': CollabOpPayload;
  /** Server to client. */
  'collab:ack': CollabAckPayload;
  /** Both ways. */
  'collab:presence': PresencePayload;
  /** Both ways. */
  'collab:leave': CollabLeavePayload;
  /** Both ways. */
  'collab:annotate': AnnotatePayload;
  /** Server to client. */
  'collab:error': CollabErrorPayload;
}

/**
 * A collaboration protocol message: a union over the message types, so
 * checking `type` narrows `payload`. `channel` is `doc:<docId>`.
 * `CollabMessage<'collab:op'>` is one kind only.
 */
export type CollabMessage<K extends CollabMessageType = CollabMessageType> = {
  [T in K]: {
    /** One of the `collab:*` types. */
    type: T;
    /** `doc:<docId>`. */
    channel: string;
    /** The type's payload. */
    payload?: CollabPayloads[T];
  };
}[K];

/**
 * A comment (or any note) attached to a range of a shared document. The
 * range moves with the text as people edit; text typed exactly at either end
 * stays outside it. If its text is deleted, the range collapses (`from === to`).
 */
export interface CollabAnnotation {
  /** Unique id, at most 100 characters. */
  id: string;
  /** Start offset (inclusive). */
  from: number;
  /** End offset (exclusive). */
  to: number;
  /** Comment text. The reference server keeps at most 4000 characters. */
  body: string;
  /** Author. The reference server uses the joining user. */
  user?: CollabUser;
  /** Whether the thread is resolved. */
  resolved?: boolean;
  /** Milliseconds since the epoch. */
  createdAt?: number;
  /** Replies, oldest first. */
  replies?: Array<{
    /** Reply text. */
    body: string;
    /** Reply author. */
    user?: CollabUser;
    /** Milliseconds since the epoch. */
    createdAt?: number;
  }>;
}

/** `collab:annotate` payload: add, change or remove an annotation. Positions are at `revision`. */
export interface AnnotatePayload {
  /** What to do with the annotation. */
  action: 'add' | 'update' | 'remove';
  /** The annotation, or the fields to change. */
  annotation: Partial<CollabAnnotation> & {
    /** Annotation id. */
    id: string;
  };
  /** Revision that `from` and `to` refer to. */
  revision?: number;
}

/** A remote collaborator, with their selection mapped to the local document. */
export interface RemoteCursor {
  /** The collaborator's connection id, assigned by the server. */
  clientId: string;
  /** Who they are. */
  user?: CollabUser;
  /** Their selection, in local positions. */
  selection?: CollabSelection;
}
