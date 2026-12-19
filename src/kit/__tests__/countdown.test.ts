import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getArethesis } from '../../core/arethesis';
import '../elements/countdown';
import { countdownParts, type Countdown } from '../countdown';
import { relativeTimes } from '../../binding/data-binder';

const START = new Date(2026, 11, 19, 12, 0, 0);
const at = (ms: number) => new Date(START.getTime() + ms).toISOString();
let visibility: DocumentVisibilityState = 'visible';

async function mount(attrs: string): Promise<Countdown> {
  document.body.innerHTML = `<a-countdown ${attrs}></a-countdown>`;
  await vi.advanceTimersByTimeAsync(0);
  return document.querySelector<Countdown>('a-countdown')!;
}
const shown = (el: Element) => el.querySelector('[aria-hidden]')!.textContent;

describe('<a-countdown>', () => {
  beforeEach(() => {
    getArethesis();
    vi.useFakeTimers();
    vi.setSystemTime(START);
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });
  afterEach(() => {
    relativeTimes.stop();
    vi.useRealTimers();
  });

  it('splits time by the calendar, and rounds up to the smallest unit', () => {
    const parts = (to: Date, units: Parameters<typeof countdownParts>[2], now = START) => countdownParts(to, now.getTime(), units).map(p => p.value);
    expect(parts(new Date(2027, 4, 1, 15, 14, 7), ['months', 'days', 'hours', 'minutes', 'seconds'])).toEqual([4, 12, 3, 14, 7]);
    expect(parts(new Date(2028, 11, 19, 12), ['years', 'months', 'days'])).toEqual([2, 0, 0]);
    expect(parts(new Date(2027, 1, 28), ['months', 'days'], new Date(2027, 0, 31))).toEqual([1, 0]);
    expect(parts(new Date(START.getTime() + 1), ['days'])).toEqual([1]);
    expect(parts(new Date(START.getTime() + 1), ['months'])).toEqual([1]);
    expect(parts(new Date(START.getTime() + 1), ['years'])).toEqual([1]);
    expect(parts(new Date(START.getTime() + 59 * 60_000 + 1), ['hours', 'minutes'])).toEqual([1, 0]);
    expect(parts(new Date(START.getTime() + 49 * 3_600_000), ['hours'])).toEqual([49]);
    expect(parts(new Date(START.getTime() - 5), ['days', 'seconds'])).toEqual([0, 0]);
  });

  it('counts down, with a calmer label', async () => {
    const to = new Date(2027, 4, 1, 15, 14, 7).toISOString();
    const el = await mount(`to="${to}" units="months days time" locale="en"`);
    expect(shown(el)).toBe('4 months 12 days 03:14:07');
    expect(el.getAttribute('role')).toBe('timer');
    expect(el.getAttribute('aria-live')).toBe('off');
    const label = el.getAttribute('aria-label');
    expect(label).toBe('4 months, 12 days, 3 hours');
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown(el)).toBe('4 months 12 days 03:14:06');
    expect(el.getAttribute('aria-label')).toBe(label);
  });

  it('fires countdown:end once, at zero', async () => {
    const ended = vi.fn();
    document.addEventListener('countdown:end', ended);
    const el = await mount(`to="${at(2500)}" units="time" locale="en"`);
    expect(shown(el)).toBe('00:00:03');
    expect(el.getAttribute('aria-label')).toBe('1 minute');
    await vi.advanceTimersByTimeAsync(2499);
    expect(shown(el)).toBe('00:00:01');
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(shown(el)).toBe('00:00:00');
    expect(ended).toHaveBeenCalledTimes(1);
    expect(relativeTimes.size).toBe(0);
    document.body.append(el); // moving it doesn't end it again
    await vi.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalledTimes(1);
    el.to = at(4000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(ended).toHaveBeenCalledTimes(2);
    document.removeEventListener('countdown:end', ended);
  });

  it('waits while the page is hidden, and catches up', async () => {
    const ended = vi.fn();
    const el = await mount(`to="${at(60_000)}" units="seconds" locale="en"`);
    el.addEventListener('countdown:end', ended);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(shown(el)).toBe('60 seconds');
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(shown(el)).toBe('0 seconds');
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('copes with bad dates and locales', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const el = await mount('to="soon"');
    expect(shown(el)).toBe('');
    expect(error).toHaveBeenCalled();
    el.setAttribute('locale', 'not a locale');
    el.setAttribute('to', at(1000));
    expect(shown(el)).toContain('00:00:01');
    expect(el.remaining).toBe(1000);
  });

  it('only re-renders what is due on the shared timer', async () => {
    await mount(`to="${at(60_000)}" units="seconds"`);
    const slow = vi.fn(() => 3_600_000);
    relativeTimes.watchWith(document.body, slow);
    await vi.advanceTimersByTimeAsync(5000);
    expect(slow).toHaveBeenCalledTimes(1);
  });
});
