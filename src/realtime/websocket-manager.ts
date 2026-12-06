/**
 * WebSocketManager: channels, presence and edits over one WebSocket.
 *
 * Messages are JSON `{ type, channel?, payload? }`. Subscribing to a channel
 * sends `{ type: 'subscribe', channel }`; channels are re-subscribed after a
 * reconnect, and messages sent while offline are queued. Subscribe to `'*'`
 * to receive everything.
 *
 * @module realtime/websocket-manager
 */

import type { ChannelCallback, ConnectionStatus, MessageEnvelope, WebSocketConfig, WebSocketMessage } from './types';
import type { JsonObject, JsonValue } from '../utils/values';
import { ReconnectPolicy } from './reconnect';
import { isJsonObject } from './cache-messages';

/** Whether parsed JSON is a message: an object with a string `type` (and a string `channel`, if any). */
function isMessage(value: JsonValue): value is JsonObject & MessageEnvelope {
  return isJsonObject(value) && typeof value.type === 'string' && (value.channel === undefined || typeof value.channel === 'string');
}

const SYSTEM_TYPES = new Set(['ping', 'pong']);

/**
 * WebSocket client with channels, an offline queue and reconnects.
 * `app.init({ websocket })` creates one as `app.ws` and gives it a token
 * provider. Collaboration sessions run over it.
 */
export class WebSocketManager {
  /** The configuration, with `pingInterval` and `maxQueue` defaults filled in. */
  readonly config: WebSocketConfig;
  private socket: WebSocket | null = null;
  /** Per channel: each subscriber's callback, and the wrapper that delivers to it. */
  private channels = new Map<string, Map<object, ChannelCallback<MessageEnvelope>>>();
  /** Serialized messages waiting for the connection. */
  private queue: string[] = [];
  private getToken: (() => Promise<string | null> | string | null) | null = null;
  private policy: ReconnectPolicy;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private generation = 0;
  private openListeners = new Set<() => void>();

  /** Create a manager. Nothing connects until `connect()`. */
  constructor(config: WebSocketConfig) {
    this.config = { pingInterval: 30000, maxQueue: 1000, ...config };
    this.policy = new ReconnectPolicy(config);
  }

  /**
   * Supply the access token sent as the `tokenParam` query parameter. Called
   * before every connection attempt. Return null to send none.
   */
  setTokenProvider(getter: () => Promise<string | null> | string | null): void {
    this.getToken = getter;
  }

  /** Current connection state. */
  get status(): ConnectionStatus {
    return this.policy.status;
  }

  /** Whether the socket is open (`readyState === 1`). */
  get isConnected(): boolean {
    return this.socket?.readyState === 1;
  }

  /** Listen for status changes. Returns an unsubscribe function. */
  onStatusChange(handler: (status: ConnectionStatus) => void): () => void {
    return this.policy.on('status', handler);
  }

  /** Called every time the connection opens (initially and after reconnects). */
  onOpen(handler: () => void): () => void {
    this.openListeners.add(handler);
    return () => this.openListeners.delete(handler);
  }

  /**
   * Open the socket. Safe to call repeatedly. On open, channels are
   * re-subscribed and queued messages are sent. A close with any code other
   * than 1000 schedules a reconnect.
   */
  async connect(): Promise<void> {
    if (this.socket || this.policy.status === 'connecting') return;
    const gen = ++this.generation;
    this.policy.status = 'connecting';

    let url = this.config.url;
    const tokenParam = this.config.tokenParam ?? 'token';
    if (tokenParam && this.getToken) {
      const token = await this.getToken();
      if (token) url += `${url.includes('?') ? '&' : '?'}${encodeURIComponent(tokenParam)}=${encodeURIComponent(token)}`;
    }
    if (gen !== this.generation) return;

    let socket: WebSocket;
    try {
      socket = this.config.socketFactory ? this.config.socketFactory(url, this.config.protocols) : new WebSocket(url, this.config.protocols);
    } catch (err) {
      console.error('WebSocket connection error:', err);
      this.policy.status = 'idle';
      this.policy.schedule(() => void this.connect());
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.policy.succeeded();
      this.startPing();
      for (const channel of this.channels.keys()) if (channel !== '*') this.rawSend({ type: 'subscribe', channel });
      this.flush();
      for (const fn of [...this.openListeners]) fn();
    };
    socket.onclose = (event: CloseEvent) => {
      // Ignore late events from a socket we already replaced.
      if (this.socket !== socket) return;
      this.socket = null;
      this.stopPing();
      this.policy.status = 'idle';
      if (event.code !== 1000) this.policy.schedule(() => void this.connect());
      else this.policy.status = 'closed';
    };
    socket.onerror = () => {
      /* onclose follows and handles reconnection */
    };
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) return;
      let message: JsonValue;
      try {
        message = JSON.parse(String(event.data)) as JsonValue;
      } catch {
        console.error('WebSocket: ignoring non-JSON message');
        return;
      }
      if (!isMessage(message) || SYSTEM_TYPES.has(message.type)) return;
      this.dispatch(message);
    };
  }

  private dispatch(message: WebSocketMessage): void {
    const targets = [message.channel ? this.channels.get(message.channel) : undefined, this.channels.get('*')];
    for (const set of targets) {
      if (!set) continue;
      for (const cb of [...set.values()]) {
        try {
          cb(message);
        } catch (err) {
          console.error('WebSocket subscriber error:', err);
        }
      }
    }
  }

  /**
   * Subscribe to a channel. The first subscriber sends `subscribe`; the last
   * unsubscribe sends `unsubscribe`. `M` is the shape of the channel's
   * messages, such as `WebSocketMessage<ChatPayload>` or `CollabMessage`; it
   * is what you expect the server to send, not checked at run time.
   */
  subscribe<M extends MessageEnvelope = WebSocketMessage>(channel: string, callback: ChannelCallback<M>): () => void {
    let set = this.channels.get(channel);
    if (!set) {
      set = new Map();
      this.channels.set(channel, set);
      if (channel !== '*' && this.isConnected) this.rawSend({ type: 'subscribe', channel });
    }
    if (!set.has(callback)) set.set(callback, message => callback(message as M));
    return () => {
      const s = this.channels.get(channel);
      if (!s?.delete(callback) || s.size > 0) return;
      this.channels.delete(channel);
      if (channel !== '*' && this.isConnected) this.rawSend({ type: 'unsubscribe', channel });
    };
  }

  /** Send a message, or queue it until connected. `P` is the payload's shape. */
  send<P = JsonValue>(message: WebSocketMessage<P>): void {
    const data = JSON.stringify(message);
    if (this.isConnected) {
      this.socket?.send(data);
      return;
    }
    this.queue.push(data);
    const max = this.config.maxQueue ?? 1000;
    if (this.queue.length > max) this.queue.splice(0, this.queue.length - max);
  }

  /** Broadcast presence data on a channel. `P` is the payload's shape. */
  sendPresence<P = JsonObject>(channel: string, payload: P): void {
    this.send<P>({ type: 'presence', channel, payload });
  }

  private rawSend(message: MessageEnvelope): void {
    this.socket?.send(JSON.stringify(message));
  }

  private flush(): void {
    const queued = this.queue.splice(0);
    for (const data of queued) this.socket?.send(data);
  }

  private startPing(): void {
    this.stopPing();
    if (!this.config.pingInterval) return;
    this.pingTimer = setInterval(() => {
      if (this.isConnected) this.rawSend({ type: 'ping' });
    }, this.config.pingInterval);
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  /** Close the connection and stop reconnecting. */
  disconnect(): void {
    this.generation++;
    this.policy.cancel();
    this.stopPing();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      try {
        socket.close(1000, 'Client disconnect');
      } catch {
        /* ignore */
      }
    }
    this.policy.status = 'closed';
  }
}
