/**
 * Binding and validation types.
 *
 * @module binding/types
 */

import type { DataRecord, DataValue, JsonPrimitive } from '../utils/values';

/**
 * Data a binding can show: usually an object (a `DataRecord`, or your own
 * interface such as `Person`), or a single value.
 */
export type BindableData = object | JsonPrimitive | undefined;

/**
 * A field callback that gets the field's value and the whole bound data.
 * (Declared with method syntax, so a config written for your own data type
 * still fits places that accept any data.)
 */
export type FieldCallback<D, R> = { bivarianceHack(value: DataValue, data: D): R }['bivarianceHack'];

/** How a value is displayed in a non-input element. */
export type DisplayType =
  | 'text'
  | 'html'
  | 'date'
  | 'datetime'
  | 'time'
  | 'relative'
  | 'currency'
  | 'number'
  | 'percent'
  | 'boolean'
  | 'image'
  | 'link'
  | 'tag'
  | 'badge'
  | 'tags';

/** How a value is edited in an input element. */
export type InputType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'url'
  | 'tel'
  | 'password'
  | 'number'
  | 'range'
  | 'color'
  | 'date'
  | 'datetime'
  | 'select'
  | 'multiselect'
  | 'checkbox'
  | 'toggle'
  | 'tags'
  | 'rich-text';

/**
 * What an input gives before `parse`: a string for most inputs, a number (or
 * `null` when empty) for `number`/`range`, a boolean for checkboxes, an array
 * for `multiselect` and `tags`, and `null` for an unchecked radio group.
 */
export type InputValue = string | number | boolean | string[] | null;

/**
 * How one field is bound: where it goes, how it's shown and edited, and how
 * it's validated. `D` is the type of the bound data, passed to callbacks.
 */
export interface FieldBindConfig<D extends BindableData = DataRecord> {
  /** Dotted path in the data. Defaults to the field's key in `fields`. */
  field?: string;
  /** Target elements. @default `[data-bind="<key>"]` */
  selector?: string;
  /** How the value is shown in a non-input target. @default 'text' */
  displayType?: DisplayType;
  /** Set when the target is an input; inferred from the element otherwise. */
  inputType?: InputType;
  /**
   * A formatter function, or a date pattern (`'MMM D'` style tokens: `YYYY MM DD HH mm ss`)
   * for `date`/`datetime`/`time` display types.
   */
  format?: string | FieldCallback<D, string>;
  /** Convert an input's raw value before it is written back. */
  parse?: (raw: InputValue) => DataValue;
  /** Write the formatted value to this attribute instead of the content. URLs are sanitized. */
  attribute?: string;
  /** Text shown when the value is empty. */
  emptyText?: string;
  /**
   * For `relative`: keep the text current as time passes ("now" becomes
   * "1 minute ago"). One shared timer serves every field. @default true
   */
  live?: boolean;
  /** Hide the target (via the `hidden` attribute) when this returns false. */
  visible?: FieldCallback<D, boolean>;
  /** `Intl` locale. @default the document language or 'en-US' */
  locale?: string;
  /** ISO currency code for `currency`. @default 'USD' */
  currency?: string;
  /** Extra `Intl` formatting options. */
  intl?: Intl.NumberFormatOptions & Intl.DateTimeFormatOptions;
  /** Labels for `boolean`. @default ['Yes', 'No'] */
  booleanLabels?: [string, string];
  /** For `html`: skip sanitizing. Only for content you fully trust. */
  trusted?: boolean;
  /** For `link`: text shown instead of the URL. */
  linkText?: string;
  /** For `link`: build the URL from the value, e.g. `v => 'mailto:' + v`. The result is sanitized. */
  href?: FieldCallback<D, string>;
  /** Write input changes back (see `BindConfig.onChange`). */
  twoWay?: boolean;
  /** Validation rules for this field's input. */
  validation?: FieldValidationConfig;
}

/**
 * An event that runs a field's validation. With `submit`, submitting the
 * bound `<form>` (or the form around it) validates every field first and is
 * blocked while anything is invalid.
 */
export type ValidationTrigger = 'blur' | 'input' | 'change' | 'submit';

/** Configuration for `DataBinder.bind()` and component bindings. `D` is the type of the bound data. */
export interface BindConfig<D extends BindableData = DataRecord> {
  /** Fields to bind, by key. The key is the data path and the `data-bind` name unless the field sets `field` or `selector`. */
  fields: Record<string, FieldBindConfig<D>>;
  /** Collection bindings: `<template>` id rendered for each item. */
  itemTemplate?: string;
  /** Template rendered when the collection is empty. */
  emptyTemplate?: string;
  /** Template rendered while the first page loads. */
  loadingTemplate?: string;
  /** Template rendered when loading fails (supports `[data-error-message]` and `[data-retry]`). */
  errorTemplate?: string;
  /** Container for collection items. @default `[data-items]`, else the component itself */
  itemsSelector?: string;
  /** Load more items when the end of the collection scrolls into view. */
  infiniteScroll?: boolean | {
    /** Start loading when the end is this many px below the visible area. @default 300 */
    threshold?: number;
    /** What scrolls: the component itself (`'self'`) or the page. @default 'viewport' */
    root?: 'self' | 'viewport';
  };
  /**
   * Keep long lists light. `'window'` (or `true`) renders only the items on
   * screen plus `overscan`, with spacers for the rest; items must be one
   * height. `'css'` keeps every item but lets the browser skip rendering
   * off-screen ones (`content-visibility`), so find-in-page and screen readers
   * still see them all; it has no effect on table rows.
   */
  virtualize?: boolean | 'window' | 'css' | VirtualizeOptions;
  /** When to validate. @default ['blur', 'change'] (and on input once a field has shown an error) */
  validateOn?: ValidationTrigger[];
  /** Render a list of errors at `[data-error-summary]` (or a selector) when `validate()` fails. */
  showErrorSummary?: boolean | string;
  /** Called with the errors when `validate()` finds any. */
  onValidationError?: (errors: ValidationError[]) => void;
  /** Called for valid input changes on `twoWay` fields. */
  onChange?: (field: string, value: DataValue) => void;
}

/**
 * A `custom` rule's function: like a validator, without `params`. Declared
 * with method syntax, so a function that expects a narrower value (say
 * `(v: number) => …`) fits.
 */
export type CustomValidator = {
  bivarianceHack(value: DataValue, context: ValidatorContext): ValidatorResult | Promise<ValidatorResult>;
}['bivarianceHack'];

/** A rule parameter: a data value, a `RegExp` (for `pattern`) or a function (for `custom`). */
export type RuleParam = DataValue | RegExp | CustomValidator;

/** A rule's `params`, by name. */
export type RuleParams = Record<string, RuleParam>;

/** One rule in a field's `validation.rules`. */
export interface ValidationRule {
  /** Validator name: built-in (`required`, `email`, `minLength`, ...) or registered. */
  type: string;
  /** Parameters, e.g. `{ min: 2 }`. Also available as `{min}` in messages. */
  params?: RuleParams;
  /** Message that replaces the validator's own. Supports `{label}` and `{param}` placeholders. */
  message?: string;
  /** Only run this rule when the predicate is true. */
  when?: (data: DataRecord) => boolean;
}

/** The third argument passed to a validator. */
export interface ValidatorContext {
  /** The field key being validated. */
  field: string;
  /** The rule being run. */
  rule: ValidationRule;
  /** All current values of the form/object. */
  data: DataRecord;
  /** Aborted when a newer validation of the same field starts. */
  signal?: AbortSignal;
}

/** `true`/`false`, an error message (`''` counts as valid), or `{ valid, message }`. May be async. */
export type ValidatorResult = boolean | string | {
  /** Whether the value passed. */
  valid: boolean;
  /** Error message; falls back to the validator's default. */
  message?: string;
};

/** A validator: gets the value, the rule's `params` and a context. Sync or async. */
export type ValidatorFn = (
  value: DataValue,
  params: RuleParams,
  context: ValidatorContext
) => ValidatorResult | Promise<ValidatorResult>;

/** A field's validation settings. */
export interface FieldValidationConfig {
  /** Rules, run in order; the first failure is the field's error. */
  rules: ValidationRule[];
  /** Debounce for input-triggered validation, in ms. @default 300 */
  debounce?: number;
  /** Human-readable name used as `{label}` in messages. */
  label?: string;
}

/** Detailed form of `BindConfig.virtualize`. */
export interface VirtualizeOptions {
  /** `'window'` renders only visible items; `'css'` uses `content-visibility`. @default 'window' */
  mode?: 'window' | 'css';
  /** Item height in px. @default measured from the first item */
  itemSize?: number;
  /** Items rendered beyond each edge of the screen. @default 8 */
  overscan?: number;
  /**
   * What scrolls: a selector inside the component, `'self'`, or `'viewport'`
   * (the page). @default `'viewport'`
   */
  scroller?: string;
}

/** A failed rule. */
export interface ValidationError {
  /** The field key. */
  field: string;
  /** The rule's `type`. */
  rule: string;
  /** The final, interpolated message. */
  message: string;
  /**
   * Set when the rule is async and its result isn't known yet. Only returned
   * by `validateFieldSync(…, { async: 'pending' })`; `message` is then `''`.
   */
  pending?: boolean;
}

/** The outcome of validating several fields. */
export interface ValidationResult {
  /** `true` when there are no errors. */
  valid: boolean;
  /** One error per failing field. */
  errors: ValidationError[];
}
