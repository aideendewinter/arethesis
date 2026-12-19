/**
 * DataBinder: render data into the DOM, patch only what changed, and wire up
 * validation and two-way editing.
 *
 * Targets are found by `[data-bind="<field>"]` unless a field gives a `selector`.
 * Display values go through safe DOM APIs: `textContent` for text, sanitized
 * URLs for links and images, and sanitized markup for `html`.
 *
 * @example
 * ```ts
 * const handle = binder.bind(card, person, {
 *   fields: {
 *     name: {},
 *     salary: { displayType: 'currency', currency: 'EUR' },
 *     email: { twoWay: true, validation: { rules: [{ type: 'required' }, { type: 'email' }] } },
 *   },
 *   onChange: (field, value) => store.upsert('Person', person.id, { [field]: value }),
 * });
 * handle.update(nextPerson);
 * ```
 *
 * @module binding/data-binder
 */

import type {
  BindableData,
  BindConfig,
  FieldBindConfig,
  FieldValidationConfig,
  InputType,
  InputValue,
  ValidationError,
  ValidationResult,
  ValidationTrigger,
} from './types';
import { ValidationEngine } from './validation-engine';
import { getPath, deepEqual } from '../utils/path';
import { formatDatePattern, parseDate, toDateInputValue, toDateTimeInputValue } from '../utils/dates';
import { sanitizeUrl } from '../utils/url';
import { sanitizeHtml } from '../utils/sanitize';
import { cssEscape, uniqueId } from '../utils/dom';
import type { DataRecord, DataValue } from '../utils/values';

/** A form-associated custom element (`static formAssociated = true`), such as `<a-combobox>`. */
export interface FormValueElement extends HTMLElement {
  value: string;
  readonly type?: string;
}
type FormControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | FormValueElement;

/** Whether `el` is a form-associated custom element with a value. */
export function isFormAssociated(el: Element): el is FormValueElement {
  return el instanceof HTMLElement && (el.constructor as { formAssociated?: boolean }).formAssociated === true && 'value' in el;
}

/** Bound data as the binder stores it, whatever its declared type. */
type Bound = BindableData;

interface FieldBinding {
  key: string;
  path: string;
  targets: Element[];
  config: FieldBindConfig<Bound>;
  lastValue: DataValue;
  initialized: boolean;
}

/** A live binding returned by `DataBinder.bind()`. `D` is the type of the bound data. */
export interface BindingHandle<D extends BindableData = DataRecord> {
  /** Patch the DOM with new data (unchanged fields are skipped). */
  update(data: D): void;
  /** Validate every field with rules; shows errors and the summary. */
  validate(): Promise<ValidationResult>;
  /** Current values of the bound inputs, by field key. */
  values(): DataRecord;
  /** Remove listeners and timers. */
  unbind(): void;
}

interface BindingState {
  root: Element;
  fields: FieldBinding[];
  config: BindConfig<Bound>;
  data: Bound;
  controller: AbortController;
  handle: BindingHandle<Bound>;
  /** Set while a submit-triggered validation runs, or while an approved submit is being re-sent. */
  submit: 'idle' | 'validating' | 'approved';
}

/** Bound data as a record of fields, for validators (`{}` for a primitive). */
function recordOf(data: Bound): DataRecord {
  // An object bound as data holds fields; its declared type (an interface, say) just isn't indexable.
  return typeof data === 'object' && data !== null && !Array.isArray(data) ? data as DataRecord : {};
}

/** A field's value at `path` in bound data. */
function valueAt(data: Bound, path: string): DataValue {
  // `getPath` walks any object; bound values are data values by contract.
  return getPath(data, path) as DataValue;
}

const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href', 'srcset', 'background', 'ping']);

function isControl(el: Element): el is FormControl {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || isFormAssociated(el);
}

function isRadio(el: Element): el is HTMLInputElement {
  return el instanceof HTMLInputElement && el.type === 'radio';
}

function isEditableHost(el: Element): el is HTMLElement {
  return el instanceof HTMLElement && (el.isContentEditable || el.getAttribute('contenteditable') === 'true');
}

function defaultLocale(): string {
  return (typeof document !== 'undefined' && document.documentElement.lang) || 'en-US';
}

/**
 * Renders data into elements, keeps them patched, and wires up two-way inputs
 * and validation. The app's binder is `app.binder`; components use it for you.
 */
export class DataBinder {
  /** The engine used for field validation. The app's binder shares `app.validation`. */
  readonly validationEngine: ValidationEngine;
  private bindings = new WeakMap<Element, BindingState>();
  private timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  private validationRuns = new WeakMap<Element, AbortController>();
  /** Checks of async rules between validation triggers; they gate write-back but show nothing. */
  private quietRuns = new WeakMap<Element, AbortController>();
  private touched = new WeakSet<Element>();

  /** @param validationEngine - Engine to validate with. @default a new `ValidationEngine` */
  constructor(validationEngine?: ValidationEngine) {
    this.validationEngine = validationEngine ?? new ValidationEngine();
  }

  /**
   * Bind data to an element. Rebinding the same element replaces the previous
   * binding (its listeners are removed first).
   */
  bind<D extends BindableData = DataRecord>(element: Element, data: D, config: BindConfig<D>): BindingHandle<D> {
    this.unbind(element);
    const controller = new AbortController();
    const fields: FieldBinding[] = [];

    for (const [key, fieldConfig] of Object.entries(config.fields)) {
      const selector = fieldConfig.selector ?? `[data-bind="${cssEscape(key)}"]`;
      const targets = Array.from(element.querySelectorAll(selector));
      if (element.matches?.(selector)) targets.unshift(element);
      fields.push({ key, path: fieldConfig.field ?? key, targets, config: fieldConfig, lastValue: undefined, initialized: false });
    }

    const handle: BindingHandle<D> = {
      update: next => this.update(element, next),
      validate: () => this.validate(element),
      values: () => this.values(element),
      unbind: () => this.unbind(element),
    };
    const state: BindingState = { root: element, fields, config, data, controller, handle, submit: 'idle' };
    this.bindings.set(element, state);

    for (const field of fields) {
      for (const target of field.targets) this.listen(state, field, target);
    }
    this.listenForSubmit(state);
    this.update(element, data);
    return handle;
  }

  /** The live handle for an element, if bound. */
  getHandle<D extends BindableData = DataRecord>(element: Element): BindingHandle<D> | undefined {
    return this.bindings.get(element)?.handle;
  }

  /** Patch bound targets with new data; unchanged values are skipped. */
  update<D extends BindableData = DataRecord>(element: Element, data: D): void {
    const state = this.bindings.get(element);
    if (!state) return;
    state.data = data;
    for (const field of state.fields) {
      const value = valueAt(data, field.path);
      if (field.initialized && deepEqual(value, field.lastValue)) continue;
      field.lastValue = value;
      field.initialized = true;
      for (const target of field.targets) {
        // Don't clobber what the user is typing.
        if (target === document.activeElement && (isControl(target) || isEditableHost(target)) && field.config.twoWay) continue;
        this.applyValue(target, value, field.config, data);
      }
    }
  }

  /** Remove listeners, timers and errors for an element. */
  unbind(element: Element): void {
    const state = this.bindings.get(element);
    if (!state) return;
    state.controller.abort();
    for (const field of state.fields) {
      for (const target of field.targets) {
        const t = this.timers.get(target);
        if (t) clearTimeout(t);
        this.validationRuns.get(target)?.abort();
        this.quietRuns.get(target)?.abort();
      }
    }
    this.bindings.delete(element);
  }

  // ── Rendering ────────────────────────────────────────────────────────────

  /** Write one value to one target. */
  applyValue<D extends BindableData = DataRecord>(target: Element, value: DataValue, config: FieldBindConfig<D>, data?: D): void {
    if (config.visible) {
      (target as HTMLElement).hidden = !config.visible(value, data as D);
    }
    if (config.attribute) {
      this.applyAttribute(target, config.attribute, this.format(value, config, data));
      return;
    }
    if (isControl(target)) {
      this.applyToControl(target, value, config);
      return;
    }
    if (config.inputType === 'rich-text' && isEditableHost(target)) {
      target.innerHTML = sanitizeHtml(value);
      return;
    }
    this.applyToDisplay(target, value, config, data);
  }

  private applyAttribute(target: Element, attribute: string, formatted: string): void {
    const name = attribute.toLowerCase();
    if (name.startsWith('on') || name === 'style' && /expression|url\s*\(/i.test(formatted)) return;
    if (URL_ATTRIBUTES.has(name)) {
      const safe = sanitizeUrl(formatted, name === 'href' || name === 'action' || name === 'formaction' || name === 'ping' ? 'link' : 'image');
      if (safe) target.setAttribute(attribute, safe);
      else target.removeAttribute(attribute);
      return;
    }
    target.setAttribute(attribute, formatted);
  }

  /** Format a value for display. `data` is passed on to a `format` function (`undefined` when omitted). */
  format<D extends BindableData = DataRecord>(value: DataValue, config: FieldBindConfig<D>, data?: D): string {
    if (typeof config.format === 'function') return config.format(value, data as D);
    if (value === null || value === undefined || value === '') return config.emptyText ?? '';
    const locale = config.locale ?? defaultLocale();
    const type = config.displayType ?? 'text';
    switch (type) {
      case 'date':
      case 'datetime':
      case 'time': {
        const date = parseDate(value);
        if (!date) return config.emptyText ?? '';
        if (typeof config.format === 'string') return formatDatePattern(date, config.format);
        if (type === 'date') return date.toLocaleDateString(locale, config.intl);
        if (type === 'time') return date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', ...config.intl });
        return date.toLocaleString(locale, config.intl);
      }
      case 'relative': {
        const date = parseDate(value);
        return date ? formatRelative(date, locale) : config.emptyText ?? '';
      }
      case 'currency':
      case 'number':
      case 'percent': {
        const num = typeof value === 'number' ? value : Number(value);
        if (isNaN(num)) return config.emptyText ?? '';
        const style = type === 'currency' ? 'currency' : type === 'percent' ? 'percent' : 'decimal';
        return new Intl.NumberFormat(locale, { style, currency: config.currency ?? 'USD', ...config.intl }).format(num);
      }
      case 'boolean': {
        const [yes, no] = config.booleanLabels ?? ['Yes', 'No'];
        return value ? yes : no;
      }
      case 'tags':
        return Array.isArray(value) ? value.join(', ') : String(value);
      default:
        return String(value);
    }
  }

  private applyToDisplay<D extends BindableData>(target: Element, value: DataValue, config: FieldBindConfig<D>, data: D | undefined): void {
    const type = config.displayType ?? 'text';
    const formatted = this.format(value, config, data);

    switch (type) {
      case 'html':
        target.innerHTML = config.trusted ? String(value ?? '') : sanitizeHtml(value);
        return;

      case 'image': {
        const src = sanitizeUrl(value, 'image');
        if (target instanceof HTMLImageElement) {
          if (src) target.src = src;
          else target.removeAttribute('src');
          return;
        }
        target.replaceChildren();
        if (src) {
          const img = document.createElement('img');
          img.src = src;
          img.alt = '';
          img.loading = 'lazy';
          target.appendChild(img);
        }
        return;
      }

      case 'link': {
        const href = sanitizeUrl(config.href ? config.href(value, data as D) : value, 'link');
        const text = config.linkText ?? formatted;
        if (target instanceof HTMLAnchorElement) {
          if (href) target.href = href;
          else target.removeAttribute('href');
          if (config.linkText !== undefined || !target.dataset.keepText) target.textContent = text;
          return;
        }
        target.replaceChildren();
        if (href) {
          const a = document.createElement('a');
          a.href = href;
          a.textContent = text;
          target.appendChild(a);
        } else {
          target.textContent = text;
        }
        return;
      }

      case 'tag':
      case 'badge': {
        target.replaceChildren();
        if (formatted) {
          const span = document.createElement('span');
          span.className = type;
          span.dataset.value = String(value);
          span.textContent = formatted;
          target.appendChild(span);
        }
        return;
      }

      case 'tags': {
        const items = Array.isArray(value) ? value : value === null || value === undefined || value === '' ? [] : String(value).split(',').map(s => s.trim());
        target.replaceChildren(...items.filter(v => v !== '').map(v => {
          const span = document.createElement('span');
          span.className = 'tag';
          span.dataset.value = String(v);
          span.textContent = String(v);
          return span;
        }));
        return;
      }

      case 'relative': {
        target.textContent = formatted;
        const date = typeof config.format === 'function' ? null : parseDate(value);
        if (date) {
          const locale = config.locale ?? defaultLocale();
          if (target instanceof HTMLTimeElement) target.dateTime = date.toISOString();
          // The exact time on hover, unless the template set its own title.
          if (!target.hasAttribute('title') || target.hasAttribute('data-relative-title')) {
            target.setAttribute('title', date.toLocaleString(locale));
            target.setAttribute('data-relative-title', '');
          }
          if (config.live !== false) relativeTimes.watch(target, date, locale);
          else relativeTimes.unwatch(target);
        } else {
          relativeTimes.unwatch(target);
        }
        return;
      }

      default:
        target.textContent = formatted;
    }
  }

  private inputTypeOf(control: FormControl, config: { inputType?: InputType }): InputType {
    if (config.inputType) return config.inputType;
    if (control instanceof HTMLSelectElement) return control.multiple ? 'multiselect' : 'select';
    if (control instanceof HTMLTextAreaElement) return 'textarea';
    const t = control.type;
    if (t === 'checkbox') return 'checkbox';
    if (t === 'number' || t === 'range') return 'number';
    if (t === 'date') return 'date';
    if (t === 'datetime-local') return 'datetime';
    return 'text';
  }

  private applyToControl(control: FormControl, value: DataValue, config: FieldBindConfig<Bound>): void {
    if (isRadio(control)) {
      // Check the radio whose value matches; never overwrite its value.
      control.checked = value !== null && value !== undefined && String(value) === control.value;
      return;
    }
    switch (this.inputTypeOf(control, config)) {
      case 'checkbox':
      case 'toggle':
        (control as HTMLInputElement).checked = Boolean(value);
        return;
      case 'multiselect': {
        const values = Array.isArray(value) ? value.map(String) : [];
        for (const option of Array.from((control as HTMLSelectElement).options)) option.selected = values.includes(option.value);
        return;
      }
      case 'date': {
        const d = parseDate(value);
        control.value = d ? toDateInputValue(d) : '';
        return;
      }
      case 'datetime': {
        const d = parseDate(value);
        control.value = d ? toDateTimeInputValue(d) : '';
        return;
      }
      case 'tags':
        control.value = Array.isArray(value) ? value.join(', ') : String(value ?? '');
        return;
      default:
        control.value = value === null || value === undefined ? '' : String(value);
    }
  }

  /** Read the current value of a bound target. */
  readValue<D extends BindableData = DataRecord>(target: Element, config: FieldBindConfig<D>): DataValue {
    let raw: InputValue;
    if (isRadio(target)) {
      raw = target.checked ? target.value : null;
    } else if (isControl(target)) {
      switch (this.inputTypeOf(target, config)) {
        case 'checkbox':
        case 'toggle':
          raw = (target as HTMLInputElement).checked;
          break;
        case 'multiselect':
          raw = Array.from((target as HTMLSelectElement).selectedOptions).map(o => o.value);
          break;
        case 'number':
        case 'range':
          raw = target.value === '' ? null : Number(target.value);
          break;
        case 'tags':
          raw = target.value.split(',').map(s => s.trim()).filter(Boolean);
          break;
        default:
          raw = target.value;
      }
    } else if (isEditableHost(target)) {
      raw = config.inputType === 'rich-text' ? sanitizeHtml(target.innerHTML) : target.textContent;
    } else {
      raw = target.textContent;
    }
    return config.parse ? config.parse(raw) : raw;
  }

  /** Current values of every bound input (by field key). */
  values(element: Element): DataRecord {
    const state = this.bindings.get(element);
    const out: DataRecord = {};
    if (!state) return out;
    for (const field of state.fields) {
      const target = this.inputTarget(field);
      out[field.key] = target ? this.readField(field, target) : valueAt(state.data, field.path);
    }
    return out;
  }

  /** The element a field's errors are shown on: its first input. */
  private inputTarget(field: FieldBinding): Element | undefined {
    return field.targets.find(t => isControl(t) || isEditableHost(t));
  }

  /** A field's value as read from `target`; for radio buttons, from whichever is checked. */
  private readField(field: FieldBinding, target: Element): DataValue {
    if (isRadio(target)) {
      const checked = field.targets.find(t => isRadio(t) && t.checked);
      return this.readValue(checked ?? target, field.config);
    }
    return this.readValue(target, field.config);
  }

  // ── Events & validation ──────────────────────────────────────────────────

  private triggers(state: BindingState): Set<ValidationTrigger> {
    return new Set(state.config.validateOn ?? ['blur', 'change']);
  }

  private listen(state: BindingState, field: FieldBinding, target: Element): void {
    const editable = isControl(target) || isEditableHost(target);
    if (!editable) return;
    const { signal } = state.controller;
    const validation = field.config.validation;
    const triggers = this.triggers(state);
    // A group of radio buttons is validated, and shows its error, as one input.
    const errorTarget = isRadio(target) ? this.inputTarget(field) ?? target : target;

    const onEdit = (kind: 'input' | 'change'): void => {
      const value = this.readField(field, target);
      const commit = (): void => {
        if (!field.config.twoWay) return;
        field.lastValue = value;
        state.config.onChange?.(field.path, value);
      };
      if (!validation) {
        commit();
        return;
      }
      const shouldValidate = triggers.has(kind) || (kind === 'input' && this.touched.has(errorTarget));
      if (!shouldValidate) {
        // Still commit valid values; errors are shown on the next trigger.
        const data = this.values(state.root);
        const sync = this.validationEngine.validateFieldSync(field.key, value, validation, data, { async: 'pending' });
        if (!sync) commit();
        else if (sync.pending) this.checkQuietly(field, errorTarget, value, validation, data, commit);
        return;
      }
      const delay = kind === 'input' ? validation.debounce ?? 300 : 0;
      this.scheduleValidation(state, field, errorTarget, delay, valid => {
        if (valid) commit();
      });
    };

    target.addEventListener('input', () => onEdit('input'), { signal });
    target.addEventListener('change', () => onEdit('change'), { signal });
    if (validation && triggers.has('blur')) {
      target.addEventListener('blur', () => {
        this.touched.add(errorTarget);
        this.scheduleValidation(state, field, errorTarget, 0);
      }, { signal });
    }
  }

  /**
   * With the `submit` trigger, validate before the bound form (or the form
   * around the bound element) submits. Submit is synchronous and rules may be
   * async, so the first submit is always stopped; if everything is valid, it's
   * sent again with the same submitter and let through without validating twice.
   */
  private listenForSubmit(state: BindingState): void {
    if (!this.triggers(state).has('submit') || !state.fields.some(f => f.config.validation)) return;
    const form = state.root instanceof HTMLFormElement ? state.root : state.root.closest('form');
    if (!form) return;
    const onSubmit = (event: SubmitEvent): void => {
      if (state.submit === 'approved') return;
      // Stop the submit, and keep other submit handlers from seeing it until it's valid.
      event.preventDefault();
      event.stopImmediatePropagation();
      if (state.submit === 'validating') return;
      state.submit = 'validating';
      const submitter = event.submitter;
      void this.validate(state.root).then(({ valid }) => {
        if (this.bindings.get(state.root) !== state) return; // unbound meanwhile
        state.submit = valid && form.isConnected ? 'approved' : 'idle';
        if (state.submit !== 'approved') return;
        try {
          if (submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement) form.requestSubmit(submitter);
          else form.requestSubmit();
        } finally {
          // requestSubmit dispatches synchronously; a blocked resubmit mustn't leave it approved.
          state.submit = 'idle';
        }
      });
    };
    // Capture, so it runs before submit handlers added on the form itself.
    form.addEventListener('submit', onSubmit, { capture: true, signal: state.controller.signal });
  }

  /** Run a field's async rules without showing errors, and commit if they pass. */
  private checkQuietly(
    field: FieldBinding,
    target: Element,
    value: DataValue,
    validation: FieldValidationConfig,
    data: DataRecord,
    commit: () => void
  ): void {
    this.quietRuns.get(target)?.abort();
    const run = new AbortController();
    this.quietRuns.set(target, run);
    void this.validationEngine.validateField(field.key, value, validation, data, run.signal).then(error => {
      if (run.signal.aborted) return;
      this.quietRuns.delete(target);
      if (!error) commit();
    });
  }

  private scheduleValidation(state: BindingState, field: FieldBinding, target: Element, delay: number, done?: (valid: boolean) => void): void {
    const existing = this.timers.get(target);
    if (existing) clearTimeout(existing);
    const run = (): void => {
      this.timers.delete(target);
      void this.validateTarget(state, field, target).then(error => done?.(error === null));
    };
    if (delay > 0) this.timers.set(target, setTimeout(run, delay));
    else run();
  }

  private async validateTarget(state: BindingState, field: FieldBinding, target: Element): Promise<ValidationError | null | undefined> {
    const validation = field.config.validation as FieldValidationConfig;
    this.validationRuns.get(target)?.abort();
    this.quietRuns.get(target)?.abort();
    const run = new AbortController();
    this.validationRuns.set(target, run);
    const value = this.readField(field, target);
    target.setAttribute('aria-busy', 'true');
    const error = await this.validationEngine.validateField(field.key, value, validation, this.values(state.root), run.signal);
    if (run.signal.aborted) return undefined; // superseded by a newer run
    target.removeAttribute('aria-busy');
    if (error) {
      this.touched.add(target);
      this.showFieldError(target, error);
    } else {
      this.clearFieldError(target);
    }
    return error;
  }

  /** Validate every field that has rules. */
  async validate(element: Element): Promise<ValidationResult> {
    const state = this.bindings.get(element);
    if (!state) return { valid: true, errors: [] };
    const errors: ValidationError[] = [];
    for (const field of state.fields) {
      if (!field.config.validation) continue;
      const target = this.inputTarget(field);
      if (target) {
        this.touched.add(target);
        const error = await this.validateTarget(state, field, target);
        if (error) errors.push(error);
      } else {
        const error = await this.validationEngine.validateField(field.key, valueAt(state.data, field.path), field.config.validation, recordOf(state.data));
        if (error) errors.push(error);
      }
    }
    this.renderSummary(element, state, errors);
    if (errors.length) state.config.onValidationError?.(errors);
    return { valid: errors.length === 0, errors };
  }

  private renderSummary(element: Element, state: BindingState, errors: ValidationError[]): void {
    const option = state.config.showErrorSummary;
    if (!option) return;
    const selector = typeof option === 'string' ? option : '[data-error-summary]';
    // A summary created earlier (when the selector matched nothing) is reused.
    let summary = element.querySelector<HTMLElement>(selector) ?? element.querySelector<HTMLElement>(':scope > [data-error-summary][data-generated]');
    if (!summary) {
      summary = document.createElement('div');
      summary.setAttribute('data-error-summary', '');
      summary.setAttribute('data-generated', '');
      element.prepend(summary);
    }
    summary.setAttribute('role', 'alert');
    summary.hidden = errors.length === 0;
    summary.replaceChildren();
    if (!errors.length) return;
    const heading = document.createElement('p');
    heading.className = 'error-summary__title';
    heading.textContent = errors.length === 1 ? 'Please fix 1 error:' : `Please fix ${errors.length} errors:`;
    const list = document.createElement('ul');
    for (const err of errors) {
      const li = document.createElement('li');
      const field = state.fields.find(f => f.key === err.field);
      const label = field?.config.validation?.label;
      // Name the field unless the message already does.
      const text = label && !err.message.toLowerCase().includes(label.toLowerCase()) ? `${label}: ${err.message}` : err.message;
      const target = (field && this.inputTarget(field)) as HTMLElement | undefined;
      if (target) {
        if (!target.id) target.id = uniqueId('field');
        const a = document.createElement('a');
        a.href = `#${target.id}`;
        a.textContent = text;
        a.addEventListener('click', e => {
          e.preventDefault();
          target.focus();
        });
        li.appendChild(a);
      } else {
        li.textContent = text;
      }
      list.appendChild(li);
    }
    summary.append(heading, list);
  }

  /** Mark a field invalid and show the message next to it. */
  showFieldError(element: Element, error: ValidationError): void {
    element.classList.add('is-invalid');
    element.setAttribute('aria-invalid', 'true');
    const errorEl = this.errorElementFor(element, error.field, true)!;
    errorEl.textContent = error.message;
    errorEl.hidden = false;
  }

  /** Clear a field's error state. */
  clearFieldError(element: Element): void {
    element.classList.remove('is-invalid');
    element.removeAttribute('aria-invalid');
    const errorEl = this.errorElementFor(element, '', false);
    if (errorEl) {
      if (errorEl.hasAttribute('data-generated')) errorEl.remove();
      else {
        errorEl.textContent = '';
        errorEl.hidden = true;
      }
      const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(id => id && id !== errorEl.id);
      if (ids.length) element.setAttribute('aria-describedby', ids.join(' '));
      else element.removeAttribute('aria-describedby');
    }
  }

  private errorElementFor(element: Element, field: string, create: boolean): HTMLElement | null {
    const describedBy = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    for (const id of describedBy) {
      const el = element.ownerDocument.getElementById(id);
      if (el?.classList.contains('field-error')) return el;
    }
    const explicit = field ? element.closest('form, [data-form], body')?.querySelector<HTMLElement>(`[data-error-for="${cssEscape(field)}"]`) : null;
    let errorEl = explicit ?? null;
    if (!errorEl) {
      if (!create) return null;
      errorEl = document.createElement('div');
      errorEl.className = 'field-error';
      errorEl.setAttribute('data-generated', '');
      element.insertAdjacentElement('afterend', errorEl);
    }
    errorEl.classList.add('field-error');
    if (!errorEl.id) errorEl.id = uniqueId('error');
    errorEl.setAttribute('aria-live', 'polite');
    element.setAttribute('aria-describedby', [...describedBy, errorEl.id].join(' '));
    return errorEl;
  }
}

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
];

/**
 * How long a relative time stays accurate enough: refresh often while it is
 * recent ("now", "20 seconds ago"), and rarely once it reads in days.
 */
function relativeRefreshDelay(date: Date, now: number): number {
  const age = Math.abs(now - date.getTime()) / 1000;
  if (age < 60) return 5_000;
  if (age < 3600) return 15_000;
  if (age < 24 * 3600) return 5 * 60_000;
  return 60 * 60_000;
}

/** Longest wait between updates of one element, in ms (so a changed system clock is noticed). */
const MAX_REFRESH = 60 * 60_000;

/**
 * Keeps every rendered `relative` value (and `<a-countdown>`) current with one
 * shared timer. The timer only runs while there is something to update and the
 * page is visible, waits for the soonest text that can change, drops elements
 * once they leave the document, and catches up as soon as a hidden tab becomes
 * visible again.
 */
export class RelativeTimeTicker {
  /** Each element, how to update it (returns the ms until its next update), and when that's due. */
  private targets = new Map<Element, { update: (now: number) => number; due: number }>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the pending timer fires (ms since epoch). */
  private due = Infinity;
  private listening = false;
  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'visible') this.tick();
    else this.clearTimer();
  };

  /** Number of elements being kept current. */
  get size(): number {
    return this.targets.size;
  }

  /** Keep `target`'s text showing `date` relative to now, in `locale`. Replaces an earlier watch of the same element. */
  watch(target: Element, date: Date, locale: string): void {
    const update = (now: number): number => {
      const text = formatRelative(date, locale, now);
      if (target.textContent !== text) target.textContent = text;
      return relativeRefreshDelay(date, now);
    };
    const now = Date.now();
    this.targets.set(target, { update, due: now + relativeRefreshDelay(date, now) });
    this.schedule(now);
  }

  /**
   * Keep `target` current with your own `update`, on the same timer. It runs
   * now, then again after the number of ms it returns (an hour at most).
   * Replaces an earlier watch of the same element; stop with `unwatch()`.
   */
  watchWith(target: Element, update: (now: number) => number): void {
    const entry = { update, due: Infinity };
    this.targets.set(target, entry);
    const now = Date.now();
    entry.due = now + Math.min(update(now), MAX_REFRESH);
    this.schedule(now);
  }

  /** Stop updating `target`. The timer stops when nothing is left. */
  unwatch(target: Element): void {
    if (this.targets.delete(target) && this.targets.size === 0) this.stop();
  }

  /** Update every watched element now. */
  tick(now = Date.now()): void {
    this.run(now, true);
  }

  /** Stop the timer and forget every element. */
  stop(): void {
    this.clearTimer();
    this.targets.clear();
    if (this.listening) document.removeEventListener('visibilitychange', this.onVisibility);
    this.listening = false;
  }

  private run(now: number, all: boolean): void {
    this.clearTimer();
    for (const [target, entry] of [...this.targets]) {
      // An earlier update may have stopped or replaced this one.
      if (this.targets.get(target) !== entry) continue;
      if (!target.isConnected) this.targets.delete(target);
      else if (all || entry.due <= now) entry.due = now + Math.min(entry.update(now), MAX_REFRESH);
    }
    if (this.targets.size) this.schedule(now);
    else this.stop();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(now: number): void {
    if (this.targets.size === 0 || typeof document === 'undefined') return;
    if (!this.listening) {
      document.addEventListener('visibilitychange', this.onVisibility);
      this.listening = true;
    }
    // Hidden: wait for visibilitychange, which updates everything at once.
    if (document.visibilityState === 'hidden') return;
    let due = Infinity;
    for (const entry of this.targets.values()) due = Math.min(due, entry.due);
    // Keep the pending timer unless something needs an earlier refresh.
    if (this.timer) {
      if (this.due <= due) return;
      clearTimeout(this.timer);
    }
    this.due = due;
    this.timer = setTimeout(() => this.run(Date.now(), false), Math.max(0, due - now));
  }
}

/** The ticker shared by every DataBinder and `<a-countdown>`. */
export const relativeTimes = new RelativeTimeTicker();

/** "3 minutes ago", "in 2 days". */
export function formatRelative(date: Date, locale = 'en-US', now = Date.now()): string {
  const seconds = Math.round((date.getTime() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size || unit === 'second') return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(0, 'second');
}
