/**
 * Minimal typed event emitter.
 *
 * @module utils/emitter
 */

/** A listener for one event, called with its payload. */
export type Listener<T> = (payload: T) => void;

/**
 * A small typed event emitter. `Events` maps each event name to its payload
 * type. A listener that throws is logged and doesn't stop the others.
 *
 * ```ts
 * const events = new Emitter<{ saved: { id: string }; closed: void }>();
 * const stop = events.on('saved', ({ id }) => console.log(id));
 * events.emit('saved', { id: '42' });
 * stop();
 * ```
 */
export class Emitter<Events extends object> {
  private listeners = new Map<keyof Events & string, Set<Listener<never>>>();
  /** `once` wrappers and the listeners they wrap, so `off(event, listener)` finds them. */
  private onceOriginals = new WeakMap<Listener<never>, Listener<never>>();

  /** Subscribe; returns an unsubscribe function. */
  on<K extends keyof Events & string>(event: K, listener: Listener<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => this.off(event, listener);
  }

  /** Subscribe for a single emission. */
  once<K extends keyof Events & string>(event: K, listener: Listener<Events[K]>): () => void {
    const wrapper: Listener<Events[K]> = payload => {
      off();
      listener(payload);
    };
    this.onceOriginals.set(wrapper as Listener<never>, listener as Listener<never>);
    const off = this.on(event, wrapper);
    return off;
  }

  /** Remove a listener added with `on()` or `once()`. */
  off<K extends keyof Events & string>(event: K, listener: Listener<Events[K]>): void {
    const set = this.listeners.get(event);
    if (!set || set.delete(listener as Listener<never>)) return;
    for (const l of set) {
      if (this.onceOriginals.get(l) === listener) {
        set.delete(l);
        return;
      }
    }
  }

  /** Call every listener of `event` with `payload`, in the order they were added. */
  emit<K extends keyof Events & string>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of [...set]) {
      try {
        (listener as Listener<Events[K]>)(payload);
      } catch (err) {
        console.error(`Error in "${String(event)}" listener:`, err);
      }
    }
  }

  /** Remove every listener of every event. */
  clear(): void {
    this.listeners.clear();
  }
}
