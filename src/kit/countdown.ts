/**
 * `<a-countdown>`: the time left until a moment, kept current.
 *
 * ```html
 * <a-countdown to="2027-04-30T18:22:00Z" units="months days time"></a-countdown>
 * ```
 *
 * shows "4 months 12 days 03:14:07". `units` picks from `years`, `months`,
 * `days`, `hours`, `minutes` and `seconds`, or `time` for `hh:mm:ss`. Units
 * at zero are left out. What's left is rounded up to the smallest unit, so it
 * only reads zero once the moment has come.
 *
 * Every countdown shares one timer with the `relative` display type, which
 * pauses while the page is hidden. Screen readers get a calmer label ("4
 * months, 12 days, 3 hours") that isn't announced as it changes.
 *
 * Event: `countdown:end` (`{ to }`), once, when the moment comes. If it passed
 * while the page was hidden, or before the element connected, it fires when
 * the page is shown, or on connect.
 *
 * @module components/countdown
 */

import { Component } from '../components/component';
import { defineComponent } from '../components/decorators';
import { relativeTimes } from '../binding/data-binder';
import { parseDate } from '../utils/dates';

/** A unit `<a-countdown>` can show. `time` is hours, minutes and seconds as `hh:mm:ss`. */
export type CountdownUnit = 'years' | 'months' | 'days' | 'hours' | 'minutes' | 'seconds' | 'time';

/** The events `<a-countdown>` fires, by name, with their `detail`. */
export interface CountdownEvents {
  /** The moment came (or had already passed when it connected). Fires once per `to`. */
  'countdown:end': { to: Date };
}

type Unit = Exclude<CountdownUnit, 'time'>;

const ORDER: readonly Unit[] = ['years', 'months', 'days', 'hours', 'minutes', 'seconds'];
const MS: Partial<Record<Unit, number>> = { hours: 3_600_000, minutes: 60_000, seconds: 1000 };
const DEFAULT_UNITS: readonly CountdownUnit[] = ['days', 'time'];

/** Calendar months later, on the last day of the month if it's shorter (Jan 31 → Feb 28). */
function addMonths(from: Date, months: number): Date {
  const date = new Date(from);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return date;
}

function addDays(from: Date, days: number): Date {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return date;
}

/** The most whole steps that fit between two dates, given a good first guess. */
function fit(from: Date, to: Date, guess: number, add: (from: Date, n: number) => Date): number {
  let n = Math.max(0, guess);
  while (n > 0 && add(from, n) > to) n--;
  while (add(from, n + 1) <= to) n++;
  return n;
}

/**
 * The time from `now` to `to`, split into `units` (largest first) and rounded
 * up to the smallest one. Years, months and days follow the local calendar.
 */
export function countdownParts(to: Date, now: number, units: Iterable<Unit>): Array<{ unit: Unit; value: number }> {
  const wanted = new Set(units);
  const shown = ORDER.filter(u => wanted.has(u));
  if (!shown.length) return [];
  const smallest = shown[shown.length - 1];
  const left = Math.max(0, to.getTime() - now);
  const values: Partial<Record<Unit, number>> = {};
  let from = new Date(to.getTime() - left);

  const size = MS[smallest];
  // Round up by counting from a little earlier, so the units above carry over by themselves.
  if (size) from = new Date(to.getTime() - Math.ceil(left / size) * size);
  else if (smallest === 'days') {
    const days = fit(from, to, Math.floor(left / 86_400_000) - 1, addDays);
    from = addDays(to, -(addDays(from, days) < to ? days + 1 : days));
  }
  if (wanted.has('years') || wanted.has('months')) {
    let months = fit(from, to, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth(), addMonths);
    if (smallest === 'months' && addMonths(from, months) < to) months++;
    if (wanted.has('years')) {
      values.years = Math.floor(months / 12);
      if (smallest === 'years' && addMonths(from, values.years * 12) < to) values.years++;
      months -= values.years * 12;
      if (!wanted.has('months')) from = addMonths(from, values.years * 12);
    }
    if (wanted.has('months')) {
      values.months = months;
      from = addMonths(from, months + (values.years ?? 0) * 12);
    }
  }
  if (wanted.has('days')) {
    values.days = fit(from, to, Math.floor((to.getTime() - from.getTime()) / 86_400_000) - 1, addDays);
    from = addDays(from, values.days);
  }
  let rest = Math.max(0, to.getTime() - from.getTime());
  for (const unit of shown) {
    const ms = MS[unit];
    if (!ms) continue;
    values[unit] = Math.floor(rest / ms);
    rest -= values[unit]! * ms;
  }
  return shown.map(unit => ({ unit, value: values[unit] ?? 0 }));
}

/** `<a-countdown>`: the time left until a moment, kept current. */
export class Countdown extends Component {
  #visual: HTMLElement | null = null;
  #label: HTMLElement | null = null;
  #to: Date | null = null;
  /** The moment `countdown:end` was last fired for, so moving the element doesn't fire it again. */
  #endedFor: number | null = null;

  /** `to`, `units` and `locale` can change at any time. */
  static get observedAttributes(): string[] {
    return ['to', 'units', 'locale'];
  }

  /** Starts again with the new `to`, `units` or `locale`. */
  attributeChangedCallback(): void {
    if (this.#visual && this.isConnected) this.#start();
  }

  /** The moment counted down to, or null if `to` is missing or isn't a date. */
  get to(): Date | null {
    return parseDate(this.getAttribute('to'));
  }

  /** Set the moment (it sets the `to` attribute). */
  set to(value: Date | string | null) {
    if (value === null) this.removeAttribute('to');
    else this.setAttribute('to', typeof value === 'string' ? value : value.toISOString());
  }

  /** Time left, in ms (0 once it's over, or without a valid `to`). */
  get remaining(): number {
    return Math.max(0, (this.to?.getTime() ?? 0) - Date.now());
  }

  protected override onConnected(): void {
    if (!this.#visual) {
      this.#label = document.createElement('span');
      this.#label.className = 'ar-visually-hidden';
      this.#visual = document.createElement('span');
      this.#visual.className = 'ar-countdown__value';
      this.#visual.setAttribute('aria-hidden', 'true');
      this.replaceChildren(this.#label, this.#visual);
      // A timer isn't announced as it changes (its implicit aria-live is off; some readers need it said).
      this.setAttribute('role', 'timer');
      this.setAttribute('aria-live', 'off');
    }
    this.#start();
  }

  protected override onDisconnected(): void {
    relativeTimes.unwatch(this);
  }

  #start(): void {
    relativeTimes.unwatch(this);
    this.#to = this.to;
    if (!this.#to) {
      if (this.hasAttribute('to')) console.error(`<a-countdown>: "${this.getAttribute('to')}" isn't a date.`);
      this.#visual!.textContent = this.#label!.textContent = '';
      this.removeAttribute('aria-label');
      return;
    }
    relativeTimes.watchWith(this, now => this.#render(now));
  }

  #units(): CountdownUnit[] {
    const asked = (this.getAttribute('units') ?? '').split(/[\s,]+/);
    const units = [...ORDER, 'time' as const].filter(u => asked.includes(u));
    return units.length ? units : [...DEFAULT_UNITS];
  }

  /** The locale to format in: the attribute, or the language of the page around it, if the browser knows it. */
  #locale(): string | undefined {
    const locale = this.getAttribute('locale') || this.closest('[lang]')?.getAttribute('lang') || undefined;
    try {
      return new Intl.NumberFormat(locale).resolvedOptions().locale;
    } catch {
      return undefined;
    }
  }

  /** Show what's left. Returns how long that stays right, in ms. */
  #render(now: number): number {
    const to = this.#to!;
    const locale = this.#locale();
    const units = this.#units();
    const time = units.includes('time');
    const plain = units.filter((u): u is Unit => u !== 'time' && !(time && u in MS));
    const all: Unit[] = time ? [...plain, 'hours', 'minutes', 'seconds'] : plain;
    const left = to.getTime() - now;

    const words = (list: Array<{ unit: Unit; value: number }>): string[] => {
      const some = list.filter(p => p.value > 0);
      return (some.length ? some : list.slice(-1)).map(({ unit, value }) =>
        new Intl.NumberFormat(locale, { style: 'unit', unit: unit.slice(0, -1), unitDisplay: 'long' }).format(value));
    };

    const parts = countdownParts(to, now, all);
    let text: string;
    if (time) {
      const two = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false });
      const before = parts.slice(0, -3).filter(p => p.value > 0);
      text = [...(before.length ? words(before) : []), parts.slice(-3).map(p => two.format(p.value)).join(':')].join(' ');
    } else {
      text = words(parts).join(' ');
    }
    if (this.#visual!.textContent !== text) this.#visual!.textContent = text;

    // For screen readers: down to the hour, or the minute in the last hour.
    const calm = all.filter(u => u !== 'seconds' && (u !== 'minutes' || left < 3_600_000 || !all.includes('hours')));
    let spoken = parts.filter(p => calm.includes(p.unit));
    // In the last minute: "1 minute", not "0 minutes".
    if (left > 0 && spoken.every(p => p.value === 0)) spoken = countdownParts(to, now, calm.length ? calm : all);
    const label = new Intl.ListFormat(locale, { type: 'unit', style: 'long' }).format(words(spoken));
    if (this.getAttribute('aria-label') !== label) {
      this.setAttribute('aria-label', label);
      this.#label!.textContent = label;
    }

    if (left <= 0) {
      relativeTimes.unwatch(this);
      if (this.#endedFor !== to.getTime()) {
        this.#endedFor = to.getTime();
        this.emit<CountdownEvents['countdown:end']>('countdown:end', { to });
      }
      return Infinity;
    }
    // Until the smallest unit shown, or the label's minutes, change.
    const step = all.includes('seconds') ? 1000 : 60_000;
    return left % step || step;
  }
}

/** Define `<a-countdown>` (idempotent). `import 'arethesis/components/countdown'` calls this. */
export function defineCountdown(): void {
  defineComponent({ tag: 'a-countdown' })(Countdown);
}
