/**
 * Polling that behaves: it pauses while the tab is hidden, refreshes when it
 * comes back, backs off when the server struggles, and never overlaps itself.
 *
 * ```ts
 * const stop = poll(signal => api.get('/notifications/count', { signal }), { every: 60_000 })
 *   .subscribe(count => updateBell(count));
 * ```
 *
 * @module utils/poll
 */

import { computeBackoff } from './backoff';
import { toError } from './errors';

/** Options for {@link poll}. */
export interface PollOptions {
  /** Time between polls, in ms, from the end of one to the start of the next. */
  every: number;
  /** Don't poll while the page is hidden. @default true */
  pauseWhenHidden?: boolean;
  /** Poll at once when a hidden page becomes visible, instead of waiting for the next turn. @default true */
  refreshOnVisible?: boolean;
  /** Delays after failures: they double from `base` up to `max`, plus a random share (`jitter`, 0–1), and go back to `every` after a success. */
  backoff?: {
    /** Delay after the first failure, in ms. @default `every` */
    base?: number;
    /** Longest delay, in ms. @default 15 minutes, or `every` if that's longer */
    max?: number;
    /** Random extra delay as a fraction of the delay. @default 0.3 */
    jitter?: number;
  };
  /** Stop for good when this aborts (a component's `this.signal`, or one you abort on logout). */
  signal?: AbortSignal;
}

/** What {@link poll} returns. Polling runs while it has subscribers. */
export interface Poller<T> {
  /** The latest value, once there is one. */
  readonly value: T | undefined;
  /**
   * Get every value (and the latest one right away, if there is one). The
   * first subscriber starts polling; the returned function unsubscribes, and
   * polling stops when nobody is left.
   */
  subscribe(onValue: (value: T) => void, onError?: (error: Error) => void): () => void;
  /** Poll now, without waiting for the next turn. Does nothing while a poll is running or nobody is subscribed. */
  refresh(): void;
  /** Stop, abort a running poll and drop every subscriber. */
  stop(): void;
}

/**
 * Call `fetcher` regularly and pass on what it returns. It gets an
 * `AbortSignal` that aborts when polling stops.
 */
export function poll<T>(fetcher: (signal: AbortSignal) => T | Promise<T>, options: PollOptions): Poller<T> {
  const { every, pauseWhenHidden = true, refreshOnVisible = true, backoff = {}, signal } = options;
  type Subscriber = { onValue: (value: T) => void; onError?: (error: Error) => void };
  const subscribers = new Set<Subscriber>();
  let run: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  let failures = 0;
  /** When the next poll is due (ms since epoch). */
  let due = 0;
  let latest: { value: T } | null = null;

  const paused = (): boolean => pauseWhenHidden && document.visibilityState === 'hidden';

  const clear = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const schedule = (): void => {
    clear();
    if (run && !busy && !paused()) timer = setTimeout(() => void tick(), Math.max(0, due - Date.now()));
  };

  /** Call every subscriber; one that throws doesn't stop the others, or the polling. */
  const notify = (call: (subscriber: Subscriber) => void): void => {
    for (const subscriber of [...subscribers]) {
      try {
        call(subscriber);
      } catch (error) {
        console.error('poll: a subscriber threw', error);
      }
    }
  };

  async function tick(): Promise<void> {
    const current = run;
    if (!current || busy) return;
    clear();
    busy = true;
    let outcome: { value: T } | { error: Error };
    try {
      outcome = { value: await fetcher(current.signal) };
    } catch (error) {
      outcome = { error: toError(error) };
    }
    // Stopped meanwhile (and maybe started again): this result is nobody's.
    if (run !== current) return;
    busy = false;
    if ('value' in outcome) {
      const { value } = (latest = outcome);
      failures = 0;
      due = Date.now() + every;
      notify(s => s.onValue(value));
    } else {
      const { error } = outcome;
      const base = backoff.base ?? every;
      due = Date.now() + computeBackoff(failures++, { baseDelay: base, maxDelay: backoff.max ?? Math.max(base, 15 * 60_000), jitter: backoff.jitter });
      notify(s => s.onError?.(error));
    }
    if (run === current) schedule();
  }

  function onVisibility(): void {
    if (paused()) clear();
    else if (document.visibilityState === 'visible' && refreshOnVisible) void tick();
    else schedule();
  }

  function start(): void {
    run = new AbortController();
    busy = false;
    failures = 0;
    due = 0;
    document.addEventListener('visibilitychange', onVisibility, { signal: run.signal });
    if (!paused()) void tick();
  }

  function stop(): void {
    clear();
    subscribers.clear();
    latest = null;
    const current = run;
    run = null;
    current?.abort();
  }

  signal?.addEventListener('abort', stop, { once: true });

  return {
    get value() {
      return latest?.value;
    },
    subscribe(onValue, onError) {
      if (signal?.aborted) return () => {};
      const subscriber: Subscriber = { onValue, onError };
      subscribers.add(subscriber);
      if (!run) start();
      else if (latest) onValue(latest.value);
      return () => {
        if (subscribers.delete(subscriber) && !subscribers.size) stop();
      };
    },
    refresh: () => void tick(),
    stop,
  };
}
