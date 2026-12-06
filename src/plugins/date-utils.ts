/**
 * `date-utils` plugin: date input mixins and date validators.
 *
 * All parsing is in the user's local timezone, so `'2026-03-02'` is March 2nd
 * everywhere, not March 1st in the Americas.
 *
 * Mixins:
 * - `datepicker`: native date input with `min`/`max`; emits `datepicker:change` `{ date }`
 * - `daterange`: two inputs (`[data-start]`/`[data-end]` or `name="start"`/`"end"`) that
 *   constrain each other; emits `daterange:change` `{ start, end }`
 *
 * Validators: `futureDate`, `pastDate`, `dateRange {min, max}`, `businessDay`, `minAge {years}`.
 *
 * @module arethesis/plugins/date-utils
 */

import type { ArethesisPlugin } from './types';
import { VERSION } from '../version';
import type { MixinInstance } from '../mixins/types';
import { parseDate, startOfDay, toDateInputValue } from '../utils/dates';
import { emit } from '../mixins/utils';

/** Options for the `datepicker` mixin. */
export interface DatePickerOptions {
  /** Earliest date allowed: a Date or a string `parseDate` accepts (`'2026-01-31'`). Sets the input's `min`. */
  min?: Date | string;
  /** Latest date allowed. Sets the input's `max`. */
  max?: Date | string;
  /** Called on every change with the picked date (local midnight), or `null` when cleared. */
  onChange?: (date: Date | null) => void;
}

/** Options for the `daterange` mixin. */
export interface DateRangeOptions {
  /** Selector for the start input, inside the element. @default '[data-start], [name="start"]' */
  startSelector?: string;
  /** Selector for the end input, inside the element. @default '[data-end], [name="end"]' */
  endSelector?: string;
  /** Called when either input changes. */
  onChange?: (range: DateRangeValue) => void;
}

/** A date range from the `daterange` mixin: each end a local-midnight Date, or `null` when empty. */
export interface DateRangeValue {
  /** The start date. */
  start: Date | null;
  /** The end date. */
  end: Date | null;
}

/** Detail of `datepicker:change`. */
export interface DatePickerChangeDetail {
  /** The picked date (local midnight), or `null` when cleared. */
  date: Date | null;
}

/** The `datepicker` mixin applied to an element. */
export interface DatePickerInstance extends MixinInstance<DatePickerOptions> {
  /** The current date, or `null`. */
  value(): Date | null;
}

/** The `daterange` mixin applied to an element. */
export interface DateRangeInstance extends MixinInstance<DateRangeOptions> {
  /** The current range. */
  value(): DateRangeValue;
}

declare module '../mixins/types' {
  interface BuiltInMixins {
    datepicker: { options: DatePickerOptions; instance: DatePickerInstance };
    daterange: { options: DateRangeOptions; instance: DateRangeInstance };
  }
  interface MixinEventMap {
    'datepicker:change': CustomEvent<DatePickerChangeDetail>;
    'daterange:change': CustomEvent<DateRangeValue>;
  }
}

function datepickerMixin(element: HTMLElement, options: DatePickerOptions = {}): DatePickerInstance {
  const input = element instanceof HTMLInputElement ? element : element.querySelector('input');
  const controller = new AbortController();
  if (!input) throw new Error('datepicker: no <input> found');
  const previousType = input.type;
  input.type = 'date';
  const min = parseDate(options.min);
  const max = parseDate(options.max);
  if (min) input.min = toDateInputValue(min);
  if (max) input.max = toDateInputValue(max);
  input.addEventListener('change', () => {
    const date = parseDate(input.value);
    options.onChange?.(date);
    emit(input, 'datepicker:change', { date });
  }, { signal: controller.signal });
  return {
    name: 'datepicker',
    element,
    options,
    value: () => parseDate(input.value),
    destroy: () => {
      controller.abort();
      input.type = previousType;
    },
  };
}

function daterangeMixin(element: HTMLElement, options: DateRangeOptions = {}): DateRangeInstance {
  const start = element.querySelector<HTMLInputElement>(options.startSelector ?? '[data-start], [name="start"]');
  const end = element.querySelector<HTMLInputElement>(options.endSelector ?? '[data-end], [name="end"]');
  if (!start || !end) throw new Error('daterange: start and end inputs are required');
  const controller = new AbortController();
  start.type = 'date';
  end.type = 'date';

  const sync = (): DateRangeValue => {
    end.min = start.value || '';
    start.max = end.value || '';
    return { start: parseDate(start.value), end: parseDate(end.value) };
  };
  const changed = (): void => {
    const range = sync();
    options.onChange?.(range);
    emit(element, 'daterange:change', range);
  };
  sync();
  start.addEventListener('change', changed, { signal: controller.signal });
  end.addEventListener('change', changed, { signal: controller.signal });
  return {
    name: 'daterange',
    element,
    options,
    value: () => ({ start: parseDate(start.value), end: parseDate(end.value) }),
    destroy: () => controller.abort(),
  };
}

const today = (): Date => startOfDay(new Date());

/**
 * Create the `date-utils` plugin: the `datepicker` and `daterange` mixins and
 * the `futureDate`, `pastDate`, `dateRange`, `businessDay` and `minAge`
 * validators. Registered by name as `'date-utils'` when you import `arethesis`.
 */
export function dateUtilsPlugin(): ArethesisPlugin {
  return {
    name: 'date-utils',
    version: VERSION,
    mixins: {
      datepicker: datepickerMixin,
      daterange: daterangeMixin,
    },
    validators: {
      futureDate: {
        fn: (value, params) => {
          const date = parseDate(value);
          if (!date) return true;
          return params.includeToday === false ? startOfDay(date) > today() : startOfDay(date) >= today();
        },
        message: 'Choose a date in the future',
      },
      pastDate: {
        fn: (value, params) => {
          const date = parseDate(value);
          if (!date) return true;
          return params.includeToday === false ? startOfDay(date) < today() : startOfDay(date) <= today();
        },
        message: 'Choose a date in the past',
      },
      dateRange: {
        fn: (value, params) => {
          const date = parseDate(value);
          if (!date) return true;
          const min = parseDate(params.min);
          const max = parseDate(params.max);
          if (min && startOfDay(date) < startOfDay(min)) return false;
          if (max && startOfDay(date) > startOfDay(max)) return false;
          return true;
        },
        message: 'Choose a date between {min} and {max}',
      },
      businessDay: {
        fn: value => {
          const date = parseDate(value);
          if (!date) return true;
          const day = date.getDay();
          return day !== 0 && day !== 6;
        },
        message: 'Choose a weekday',
      },
      minAge: {
        fn: (value, params) => {
          const date = parseDate(value);
          if (!date) return true;
          const years = Number(params.years ?? 18);
          const limit = today();
          limit.setFullYear(limit.getFullYear() - years);
          return startOfDay(date) <= limit;
        },
        message: 'You must be at least {years} years old',
      },
    },
  };
}
