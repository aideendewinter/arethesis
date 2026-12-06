/**
 * SSEManager: Server-Sent Events for cache invalidation and live data.
 *
 * Built-in events (named SSE events, or a generic message whose `action` field
 * names the event):
 * - `invalidate` `{ type, id? , ids? }`: mark objects stale (bound components refetch)
 * - `delete` `{ type, id }`: remove an object and drop it from list views
 * - `upsert` `{ type, id?, data }`: write fresh data into the store
 *
 * Any other event is available through `on(name, handler)`.
 *
 * Reconnects are handled here, not by EventSource itself, so each attempt
 * uses a freshly refreshed access token.
 *
 * @module realtime/sse-manager
 */

import type { ConnectionStatus, SSEConfig } from './types';
import type { JsonValue } from '../utils/values';
import type { ObjectStore } from '../data/object-store';
import type { ListViewRegistry } from '../data/list-view-registry';
import { ReconnectPolicy } from './reconnect';
import { Emitter } from '../utils/emitter';
import { applyCacheMessage, isJsonObject } from './cache-messages';

/** An SSE event as handlers see it: the parsed data and the original event. */
interface Received {
  data: JsonValue;
  event: MessageEvent<string>;
}

/**
 * Server-Sent Events client. `app.init({ sse })` creates one as `app.sse`,
 * connects it to the store and list views, and gives it a token provider.
 */
export class SSEManager {
  /** The configuration this manager was created with. */
  readonly config: SSEConfig;
  private source: EventSource | null = null;
  private store: ObjectStore | null = null;
  private listViews: ListViewRegistry | null = null;
  private getToken: (() => Promise<string | null> | string | null) | null = null;
  private policy: ReconnectPolicy;
  private generation = 0;
  private lastEventId: string | null = null;
  private handlers = new Emitter<Record<string, Received>>();
  private customEvents = new Set<string>();

  /** Create a manager. Nothing connects until `connect()`. */
  constructor(config: SSEConfig) {
    this.config = config;
    this.policy = new ReconnectPolicy(config);
  }

  /**
   * Apply the built-in `invalidate`, `delete` and `upsert` events to this
   * store, and to these list views if given. Without a store, built-in events
   * are only passed to `on()` handlers.
   */
  connectStore(store: ObjectStore, listViews?: ListViewRegistry): void {
    this.store = store;
    this.listViews = listViews ?? null;
  }

  /**
   * Supply the access token sent as the `tokenParam` query parameter. Called
   * before every connection attempt, so each reconnect gets a fresh token.
   * Return null to send none.
   */
  setTokenProvider(getter: () => Promise<string | null> | string | null): void {
    this.getToken = getter;
  }

  /** Current connection state. */
  get status(): ConnectionStatus {
    return this.policy.status;
  }

  /** Whether the stream is open. */
  get isConnected(): boolean {
    return this.policy.status === 'open';
  }

  /** Listen for status changes. */
  onStatusChange(handler: (status: ConnectionStatus) => void): () => void {
    return this.policy.on('status', handler);
  }

  /**
   * Listen for a named event (including built-ins). `T` is the shape of the
   * event's data: parsed JSON, or the raw string if it isn't JSON. Returns
   * an unsubscribe function.
   */
  on<T = JsonValue>(event: string, handler: (data: T, event: MessageEvent<string>) => void): () => void {
    if (!['invalidate', 'delete', 'upsert', 'message', 'ping'].includes(event) && !this.customEvents.has(event)) {
      this.customEvents.add(event);
      this.source?.addEventListener(event, e => this.dispatch(event, e as MessageEvent<string>));
    }
    return this.handlers.on(event, ({ data, event: e }) => handler(data as T, e));
  }

  /** Open the stream. Safe to call repeatedly. */
  async connect(): Promise<void> {
    if (this.source || this.policy.status === 'connecting') return;
    const gen = ++this.generation;
    this.policy.status = 'connecting';
    const url = await this.buildUrl();
    if (gen !== this.generation) return; // disconnected while fetching the token

    let source: EventSource;
    try {
      const init: EventSourceInit = { withCredentials: this.config.withCredentials };
      source = this.config.eventSourceFactory ? this.config.eventSourceFactory(url, init) : new EventSource(url, init);
    } catch (err) {
      console.error('SSE connection error:', err);
      this.source = null;
      this.policy.status = 'idle';
      this.policy.schedule(() => void this.connect());
      return;
    }
    this.source = source;

    source.onopen = () => {
      if (this.source === source) this.policy.succeeded();
    };
    source.onerror = () => {
      if (this.source !== source) return;
      // Take over reconnection so the next attempt gets a fresh token.
      source.close();
      this.source = null;
      this.policy.status = 'idle';
      this.policy.schedule(() => void this.connect());
    };
    source.onmessage = e => this.handleGeneric(e);
    for (const name of ['invalidate', 'delete', 'upsert', 'ping', ...this.customEvents]) {
      source.addEventListener(name, e => this.dispatch(name, e as MessageEvent<string>));
    }
  }

  private async buildUrl(): Promise<string> {
    const params: string[] = [];
    const tokenParam = this.config.tokenParam ?? 'token';
    if (tokenParam && this.getToken) {
      const token = await this.getToken();
      if (token) params.push(`${encodeURIComponent(tokenParam)}=${encodeURIComponent(token)}`);
    }
    const idParam = this.config.lastEventIdParam ?? 'lastEventId';
    if (idParam && this.lastEventId) params.push(`${encodeURIComponent(idParam)}=${encodeURIComponent(this.lastEventId)}`);
    if (!params.length) return this.config.url;
    return `${this.config.url}${this.config.url.includes('?') ? '&' : '?'}${params.join('&')}`;
  }

  private parse(event: MessageEvent<string>): JsonValue {
    if (event.lastEventId) this.lastEventId = event.lastEventId;
    const text = String(event.data);
    try {
      return JSON.parse(text) as JsonValue;
    } catch {
      return text;
    }
  }

  private dispatch(name: string, event: MessageEvent<string>): void {
    const data = this.parse(event);
    this.applyBuiltIn(name, data);
    this.handlers.emit(name, { data, event });
  }

  /** Generic `message` events: `{ action: 'invalidate' | 'delete' | 'upsert', type, ... }`. */
  private handleGeneric(event: MessageEvent<string>): void {
    const data = this.parse(event);
    const named = isJsonObject(data) ? (data.action ?? data.event) : undefined;
    const action = typeof named === 'string' ? named : undefined;
    if (action) {
      this.applyBuiltIn(action, data);
      this.handlers.emit(action, { data, event });
    }
    this.handlers.emit('message', { data, event });
  }

  private applyBuiltIn(name: string, data: JsonValue): void {
    if (this.store) applyCacheMessage(this.store, this.listViews, name, data, 'sse');
  }

  /** Close the stream and stop reconnecting. */
  disconnect(): void {
    this.generation++;
    this.policy.cancel();
    this.source?.close();
    this.source = null;
    this.policy.status = 'closed';
  }
}
