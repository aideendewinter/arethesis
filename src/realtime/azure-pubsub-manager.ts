/**
 * AzurePubSubManager: Azure Web PubSub over the `json.webpubsub.azure.v1`
 * subprotocol, with groups as channels.
 *
 * - Connects through your negotiate endpoint (which returns `{ url }` or `{ token }`).
 * - Joins, leaves and sends with acks; groups are rejoined after reconnects.
 * - Optionally applies cache invalidation messages, but **only** ones sent by
 *   the server, so other clients in a group can't tamper with your cache.
 *
 * @module realtime/azure-pubsub-manager
 */

import type {
  AzurePubSubConfig,
  AzurePubSubMessage,
  AzurePubSubNegotiateResponse,
  ChannelCallback,
  ConnectionStatus,
} from './types';
import type { ObjectStore } from '../data/object-store';
import type { ListViewRegistry } from '../data/list-view-registry';
import type { JsonValue } from '../utils/values';
import { ReconnectPolicy } from './reconnect';
import { applyCacheMessage, isJsonObject } from './cache-messages';

const SUBPROTOCOL = 'json.webpubsub.azure.v1';

interface ServerMessage {
  type: 'system' | 'message' | 'ack';
  event?: 'connected' | 'disconnected';
  from?: 'server' | 'group';
  group?: string;
  fromUserId?: string;
  dataType?: 'json' | 'text' | 'binary';
  data?: JsonValue;
  ackId?: number;
  success?: boolean;
  error?: { name?: string; message?: string };
  connectionId?: string;
  userId?: string;
}

const str = (value: JsonValue | undefined): string | undefined => (typeof value === 'string' ? value : undefined);
const oneOf = <K extends string>(value: JsonValue | undefined, options: readonly K[]): K | undefined =>
  options.find(option => option === value);

/** Read a server message from parsed JSON, keeping only well-typed fields. Null if it isn't one. */
function toServerMessage(value: JsonValue): ServerMessage | null {
  if (!isJsonObject(value)) return null;
  const type = oneOf(value.type, ['system', 'message', 'ack'] as const);
  if (!type) return null;
  const error = isJsonObject(value.error) ? { name: str(value.error.name), message: str(value.error.message) } : undefined;
  return {
    type,
    event: oneOf(value.event, ['connected', 'disconnected'] as const),
    from: oneOf(value.from, ['server', 'group'] as const),
    group: str(value.group),
    fromUserId: str(value.fromUserId),
    dataType: oneOf(value.dataType, ['json', 'text', 'binary'] as const),
    data: value.data,
    ackId: typeof value.ackId === 'number' ? value.ackId : undefined,
    success: typeof value.success === 'boolean' ? value.success : undefined,
    error,
    connectionId: str(value.connectionId),
    userId: str(value.userId),
  };
}

interface ClientMessage<T = JsonValue> {
  type: 'joinGroup' | 'leaveGroup' | 'sendToGroup' | 'event';
  group?: string;
  dataType?: 'json' | 'text';
  data?: T;
  ackId?: number;
  noEcho?: boolean;
  event?: string;
}

/**
 * Azure Web PubSub client. `app.init({ azurePubSub })` creates one as
 * `app.azurePubSub`, connects it to the store and list views, and gives it a
 * token provider for the negotiate request.
 */
export class AzurePubSubManager {
  /** The configuration, with `ackTimeout` and `autoJoinGroups` defaults filled in. */
  readonly config: AzurePubSubConfig;
  private socket: WebSocket | null = null;
  /** Per group: each subscriber's callback, and the wrapper that delivers to it. */
  private channels = new Map<string, Map<object, ChannelCallback<AzurePubSubMessage>>>();
  private joined = new Set<string>();
  private joining = new Map<string, Promise<void>>();
  /** Sends waiting for the connection. */
  private queue: Array<() => Promise<void>> = [];
  private acks = new Map<number, { resolve: () => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private ackId = 0;
  private store: ObjectStore | null = null;
  private listViews: ListViewRegistry | null = null;
  private getToken: (() => Promise<string | null> | string | null) | null = null;
  private policy: ReconnectPolicy;
  private generation = 0;
  private connectionId: string | null = null;
  private userId: string | null = null;

  /** Create a manager. Nothing connects until `connect()`. */
  constructor(config: AzurePubSubConfig) {
    this.config = { ackTimeout: 15000, autoJoinGroups: [], ...config };
    this.policy = new ReconnectPolicy(config);
  }

  /**
   * Apply server-sent cache messages to this store and these list views
   * (only with `enableCacheInvalidation`).
   */
  connectStore(store: ObjectStore, listViews?: ListViewRegistry): void {
    this.store = store;
    this.listViews = listViews ?? null;
  }

  /**
   * Supply the access token sent as `Authorization: Bearer` with each
   * negotiate request. Return null to send none.
   */
  setTokenProvider(getter: () => Promise<string | null> | string | null): void {
    this.getToken = getter;
  }

  /** Current connection state. */
  get status(): ConnectionStatus {
    return this.policy.status;
  }

  /** Whether the socket is open and Azure has sent its `connected` event. */
  get isConnected(): boolean {
    return this.socket?.readyState === 1 && this.connectionId !== null;
  }

  /** Listen for status changes. Returns an unsubscribe function. */
  onStatusChange(handler: (status: ConnectionStatus) => void): () => void {
    return this.policy.on('status', handler);
  }

  /** The connection id Azure assigned, or null while disconnected. */
  getConnectionId(): string | null {
    return this.connectionId;
  }

  /** The user id Azure reports for this connection (from the access token), or null. */
  getUserId(): string | null {
    return this.userId;
  }

  /**
   * Negotiate and open the socket. Safe to call repeatedly. Once Azure
   * confirms the connection, `autoJoinGroups`, subscribed groups and
   * previously joined groups are joined, and queued messages are sent.
   */
  async connect(): Promise<void> {
    if (this.socket || this.policy.status === 'connecting') return;
    const gen = ++this.generation;
    this.policy.status = 'connecting';
    let url: string;
    try {
      url = await this.negotiate();
    } catch (err) {
      if (gen !== this.generation) return;
      console.error('Azure PubSub negotiate failed:', err);
      this.policy.status = 'idle';
      this.policy.schedule(() => void this.connect());
      return;
    }
    // disconnect() was called during negotiation.
    if (gen !== this.generation) return;

    let socket: WebSocket;
    try {
      socket = this.config.socketFactory ? this.config.socketFactory(url, SUBPROTOCOL) : new WebSocket(url, SUBPROTOCOL);
    } catch (err) {
      console.error('Azure PubSub connection error:', err);
      this.policy.status = 'idle';
      this.policy.schedule(() => void this.connect());
      return;
    }
    this.socket = socket;
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) return;
      let message: JsonValue;
      try {
        message = JSON.parse(String(event.data)) as JsonValue;
      } catch {
        return;
      }
      const parsed = toServerMessage(message);
      if (parsed) this.handle(parsed);
    };
    socket.onclose = (event: CloseEvent) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.connectionId = null;
      this.failAcks('Connection closed');
      this.policy.status = 'idle';
      if (event.code !== 1000) this.policy.schedule(() => void this.connect());
      else this.policy.status = 'closed';
    };
    socket.onerror = () => {
      /* onclose follows */
    };
  }

  private async negotiate(): Promise<string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = this.getToken ? await this.getToken() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    const fetchImpl = this.config.fetch ?? globalThis.fetch.bind(globalThis);
    const response = await fetchImpl(this.config.negotiateUrl, { method: 'POST', headers, credentials: 'include' });
    if (!response.ok) throw new Error(`Negotiate failed: ${response.status}`);
    const data = (await response.json()) as AzurePubSubNegotiateResponse;
    if (data.url) return data.url;
    if (data.token && this.config.endpoint) {
      return `${this.config.endpoint}${this.config.endpoint.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(data.token)}`;
    }
    throw new Error('Negotiate response has no url (or token without an endpoint)');
  }

  private handle(message: ServerMessage): void {
    if (message.type === 'system' && message.event === 'connected') {
      this.connectionId = message.connectionId ?? null;
      this.userId = message.userId ?? null;
      this.policy.succeeded();
      const groups = new Set([...(this.config.autoJoinGroups ?? []), ...this.joined, ...[...this.channels.keys()].filter(c => c !== '*')]);
      this.joined.clear();
      for (const group of groups) this.joinGroup(group).catch(err => console.error('Failed to join group', group, err));
      this.flush();
      return;
    }
    if (message.type === 'ack' && message.ackId !== undefined) {
      const pending = this.acks.get(message.ackId);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.acks.delete(message.ackId);
      // "Duplicate" means the operation already succeeded.
      if (message.success || message.error?.name === 'Duplicate') pending.resolve();
      else pending.reject(new Error(message.error?.message ?? 'Operation failed'));
      return;
    }
    if (message.type === 'message') {
      const from = message.from ?? 'group';
      const data = message.data ?? null;
      if (this.config.enableCacheInvalidation && from === 'server' && this.store && isJsonObject(data) && typeof data.action === 'string') {
        applyCacheMessage(this.store, this.listViews, data.action, data, 'azure-pubsub');
      }
      this.dispatch({
        type: 'message',
        group: message.group,
        channel: message.group,
        from,
        fromUserId: message.fromUserId,
        dataType: message.dataType,
        payload: data,
      });
    }
  }

  private dispatch(message: AzurePubSubMessage): void {
    for (const set of [message.group ? this.channels.get(message.group) : undefined, this.channels.get('*')]) {
      if (!set) continue;
      for (const cb of [...set.values()]) {
        try {
          cb(message);
        } catch (err) {
          console.error('Azure PubSub subscriber error:', err);
        }
      }
    }
  }

  /**
   * Subscribe to a group (`'*'` for every message). Joins the group if needed.
   * `T` is the shape of the group's payloads; it isn't checked at run time.
   */
  subscribe<T = JsonValue>(group: string, callback: ChannelCallback<AzurePubSubMessage<T>>): () => void {
    let set = this.channels.get(group);
    if (!set) {
      set = new Map();
      this.channels.set(group, set);
    }
    if (!set.has(callback)) set.set(callback, message => callback(message as AzurePubSubMessage<T>));
    if (group !== '*' && this.isConnected) this.joinGroup(group).catch(err => console.error('Failed to join group', group, err));
    return () => {
      const s = this.channels.get(group);
      if (!s?.delete(callback) || s.size > 0) return;
      this.channels.delete(group);
      if (group !== '*' && this.joined.has(group) && this.isConnected) {
        this.leaveGroup(group).catch(err => console.error('Failed to leave group', group, err));
      }
    };
  }

  /** Join a group (deduplicated while in flight). */
  joinGroup(group: string): Promise<void> {
    if (this.joined.has(group)) return Promise.resolve();
    const existing = this.joining.get(group);
    if (existing) return existing;
    const promise = this.sendWithAck({ type: 'joinGroup', group })
      .then(() => {
        this.joined.add(group);
      })
      .finally(() => this.joining.delete(group));
    this.joining.set(group, promise);
    return promise;
  }

  /** Leave a group. Does nothing if the group isn't joined. Resolves when acknowledged. */
  async leaveGroup(group: string): Promise<void> {
    if (!this.joined.has(group)) return;
    await this.sendWithAck({ type: 'leaveGroup', group });
    this.joined.delete(group);
  }

  /**
   * Send JSON data to a group. Resolves when acknowledged. While disconnected
   * the message is queued and the promise resolves at once.
   * `noEcho: true` keeps the message from coming back to this connection.
   */
  sendToGroup<T = JsonValue>(group: string, data: T, options: { noEcho?: boolean } = {}): Promise<void> {
    return this.sendWithAck({ type: 'sendToGroup', group, dataType: 'json', data, noEcho: options.noEcho ?? false });
  }

  /** Send a custom event to the server-side handler. Queued like `sendToGroup()` while disconnected. `T` is the data's shape. */
  sendEvent<T = JsonValue>(event: string, data: T): Promise<void> {
    return this.sendWithAck({ type: 'event', event, dataType: 'json', data });
  }

  private sendWithAck<T = JsonValue>(message: ClientMessage<T>): Promise<void> {
    if (!this.isConnected) {
      // Joins are replayed from `channels`/`joined` on connect; queue the rest.
      if (message.type !== 'joinGroup' && message.type !== 'leaveGroup') this.queue.push(() => this.sendWithAck(message));
      return Promise.resolve();
    }
    const ackId = ++this.ackId;
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.acks.delete(ackId)) reject(new Error('Ack timeout'));
      }, this.config.ackTimeout);
      this.acks.set(ackId, { resolve, reject, timer });
      this.socket!.send(JSON.stringify({ ...message, ackId }));
    });
  }

  private flush(): void {
    for (const send of this.queue.splice(0)) {
      send().catch((err: Error) => console.error('Queued message failed:', err));
    }
  }

  private failAcks(reason: string): void {
    for (const pending of this.acks.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
    this.acks.clear();
  }

  /** Close the connection, reject pending acks and stop reconnecting. */
  disconnect(): void {
    this.generation++;
    this.policy.cancel();
    const socket = this.socket;
    this.socket = null;
    this.connectionId = null;
    this.failAcks('Disconnected');
    if (socket) {
      socket.onmessage = socket.onclose = socket.onerror = null;
      try {
        socket.close(1000, 'Client disconnect');
      } catch {
        /* ignore */
      }
    }
    this.policy.status = 'closed';
  }
}
