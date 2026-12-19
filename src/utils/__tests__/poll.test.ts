import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { poll } from '../poll';

let visibility: DocumentVisibilityState;
const show = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('poll', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });
  afterEach(() => void vi.useRealTimers());

  it('polls at once, then regularly, until unsubscribed', async () => {
    let n = 0;
    let signal!: AbortSignal;
    const seen: number[] = [];
    const stop = poll(s => ((signal = s), ++n), { every: 1000 }).subscribe(v => seen.push(v));
    await vi.advanceTimersByTimeAsync(2500);
    expect(seen).toEqual([1, 2, 3]);
    stop();
    expect(signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(n).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses while hidden and refreshes on return', async () => {
    const fetcher = vi.fn(() => 1);
    const stop = poll(fetcher, { every: 1000 }).subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    show('hidden');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    show('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    stop();
  });

  it('waits for its turn on return with refreshOnVisible: false', async () => {
    const fetcher = vi.fn(() => 1);
    const stop = poll(fetcher, { every: 1000, refreshOnVisible: false }).subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    show('hidden');
    await vi.advanceTimersByTimeAsync(400);
    show('visible');
    await vi.advanceTimersByTimeAsync(500);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(fetcher).toHaveBeenCalledTimes(2);
    stop();
  });

  it('backs off after errors, up to max, and recovers', async () => {
    let fail = true;
    const times: number[] = [];
    const start = Date.now();
    const errors: string[] = [];
    const stop = poll(() => {
      times.push(Date.now() - start);
      if (fail) throw new Error('down');
      return 1;
    }, { every: 1000, backoff: { base: 1000, max: 3000, jitter: 0 } }).subscribe(() => {}, e => errors.push(e.message));
    await vi.advanceTimersByTimeAsync(6000);
    expect(times).toEqual([0, 1000, 3000, 6000]);
    expect(errors).toHaveLength(4);
    fail = false;
    await vi.advanceTimersByTimeAsync(4000);
    expect(times).toEqual([0, 1000, 3000, 6000, 9000, 10_000]);
    stop();
  });

  it('stops for good with its signal, and drops a late answer', async () => {
    const controller = new AbortController();
    const seen: number[] = [];
    let answer!: (n: number) => void;
    const poller = poll(() => new Promise<number>(r => (answer = r)), { every: 1000, signal: controller.signal });
    poller.subscribe(v => seen.push(v));
    poller.refresh(); // already running: never two at once
    controller.abort();
    answer(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toEqual([]);
    poller.subscribe(v => seen.push(v));
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toEqual([]);
  });

  it('shares one loop, gives late subscribers the latest value, and survives one that throws', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetcher = vi.fn(() => 7);
    const poller = poll(fetcher, { every: 1000 });
    poller.subscribe(() => { throw new Error('bad'); });
    await vi.advanceTimersByTimeAsync(0);
    const late: number[] = [];
    poller.subscribe(v => late.push(v));
    expect(late).toEqual([7]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(late).toEqual([7, 7]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalled();
    poller.stop();
    expect(poller.value).toBeUndefined();
  });
});
