/**
 * A base class for components that are form controls. They take part in a
 * native `<form>` like an `<input>`: their value is submitted under their
 * `name`, `required` and custom errors show up in `validity`, and a form
 * `reset`, a disabled `<fieldset>` and back/forward restore all work.
 *
 * ```ts
 * class StarRating extends FormAssociatedComponent<number> {
 *   protected get focusTarget() { return this.querySelector('[role=slider]')!; }
 *   protected serialize(value: number) { return String(value); }
 *   protected parse(state: string) { return Number(state); }
 * }
 * ```
 *
 * The component is in the Light DOM, so its inner input must not have a
 * `name` of its own (or the form would submit it twice). Labels that point
 * at the component (`<label for>`) name its `focusTarget`.
 *
 * @module components/form-associated
 */

import { Component } from './component';
import { uniqueId } from '../utils/dom';

/**
 * Base class for components that are form controls. Implement `focusTarget`,
 * `serialize`, `parse` and `emptyValue`, and call `commitValue()` when the
 * user changes the value. `V` is the value type.
 */
export abstract class FormAssociatedComponent<V = string> extends Component {
  /** Tells the browser this element takes part in forms. */
  static formAssociated = true;

  /** `null` where `attachInternals` isn't supported; the component then works without a form. */
  protected readonly internals: ElementInternals | null =
    typeof (this as Partial<HTMLElement>).attachInternals === 'function' ? this.attachInternals() : null;

  #value: V | undefined;
  #default: V | undefined;
  #customError = '';
  #errorMessage = '';

  /** The element that takes focus and carries the accessible name and `aria-invalid`. */
  protected abstract get focusTarget(): HTMLElement;
  /** How the value is submitted. `null` submits nothing. */
  protected abstract serialize(value: V): string | FormData | null;
  /** Read back a value saved by back/forward restore (the string `serialize` produced). */
  protected abstract parse(state: string): V;
  /** The value when nothing is chosen. */
  protected abstract emptyValue(): V;

  /**
   * Read back a value saved by back/forward restore when `serialize` returned
   * `FormData`. The default parses the first string entry; override it when
   * the value has several entries (a multi-select, for example).
   */
  protected parseFormData(state: FormData): V {
    const first = [...state.values()].find((v): v is string => typeof v === 'string');
    return first === undefined ? this.emptyValue() : this.parse(first);
  }

  /** The name the value is submitted under; reflects the `name` attribute. */
  get name(): string {
    return this.getAttribute('name') ?? '';
  }
  set name(value: string) {
    this.setAttribute('name', value);
  }

  /** The form this control belongs to, or `null`. */
  get form(): HTMLFormElement | null {
    return this.internals?.form ?? this.closest('form');
  }

  /**
   * The current value, or `emptyValue()` if none is set. Setting it doesn't
   * fire events; the first value set becomes the value a form reset restores.
   */
  get value(): V {
    return this.#value ?? this.emptyValue();
  }
  set value(next: V) {
    this.#default ??= next;
    this.commitValue(next, { silent: true });
  }

  /** Reflects the `disabled` attribute. A disabled `<fieldset>` calls `onDisabledChange()` instead. */
  get disabled(): boolean {
    return this.hasAttribute('disabled');
  }
  set disabled(value: boolean) {
    this.toggleAttribute('disabled', value);
  }

  /** Reflects the `required` attribute; an empty value (see `isEmpty()`) is then invalid. */
  get required(): boolean {
    return this.hasAttribute('required');
  }
  set required(value: boolean) {
    this.toggleAttribute('required', value);
    this.#revalidate();
  }

  /** The control's `ValidityState`; `undefined` without `attachInternals`. */
  get validity(): ValidityState | undefined {
    return this.internals?.validity;
  }

  /** The current error message, or `''` when valid. */
  get validationMessage(): string {
    return this.internals?.validationMessage ?? this.#errorMessage;
  }

  /** Whether the control takes part in constraint validation. */
  get willValidate(): boolean {
    return this.internals?.willValidate ?? !this.disabled;
  }

  /** `true` if valid; otherwise fires `invalid` (with `attachInternals`) and returns `false`. */
  checkValidity(): boolean {
    return this.internals ? this.internals.checkValidity() : !this.#errorMessage;
  }

  /** Like `checkValidity()`, and the browser also shows the message. */
  reportValidity(): boolean {
    return this.internals ? this.internals.reportValidity() : !this.#errorMessage;
  }

  /** Set (or with `''`, clear) an error of your own, as on a native input. */
  setCustomValidity(message: string): void {
    this.#customError = message;
    this.#revalidate();
  }

  override focus(options?: FocusOptions): void {
    this.focusTarget.focus(options);
  }

  /**
   * Set the value from the user: updates the form value and validity, and
   * fires `input` and `change` (unless `silent`).
   */
  protected commitValue(next: V, { silent = false }: { silent?: boolean } = {}): void {
    this.#value = next;
    const submitted = this.serialize(next);
    // The state is saved for back/forward restore; FormData is a valid state too.
    this.internals?.setFormValue(submitted, submitted);
    this.#revalidate();
    this.onValueChange(next);
    if (!silent) {
      this.dispatchEvent(new Event('input', { bubbles: true }));
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  /** Called whenever the value changes; render it here. */
  protected onValueChange(_value: V): void {}

  /** Whether the value counts as empty for `required`. */
  protected isEmpty(value: V): boolean {
    const submitted = this.serialize(value);
    return submitted === null || submitted === '';
  }

  /** Extra validation of your own; return a message, or `''` if valid. */
  protected validate(_value: V): string {
    return '';
  }

  #revalidate(): void {
    const value = this.value;
    let flags: ValidityStateFlags = {};
    let message: string;
    if (this.#customError) {
      flags = { customError: true };
      message = this.#customError;
    } else if (this.required && this.isEmpty(value)) {
      flags = { valueMissing: true };
      message = 'Please fill in this field.';
    } else {
      message = this.validate(value);
      if (message) flags = { customError: true };
    }
    this.#errorMessage = message;
    this.focusTargetOrNull()?.setAttribute('aria-invalid', String(!!message && this.#touched));
    if (!this.internals) return;
    const anchor = message ? this.focusTargetOrNull() ?? undefined : undefined;
    this.internals.setValidity(flags, message, anchor);
  }

  #touched = false;

  /** Mark as interacted with, so `aria-invalid` shows (call on blur). */
  protected markTouched(): void {
    this.#touched = true;
    this.#revalidate();
  }

  /** `focusTarget`, or `null` if it can't be resolved yet (before the template renders). */
  protected focusTargetOrNull(): HTMLElement | null {
    try {
      return this.focusTarget;
    } catch {
      return null;
    }
  }

  /** Connects as a `Component`, then links `<label for>` elements and computes validity once rendered. */
  override connectedCallback(): Promise<void> {
    const done = super.connectedCallback();
    void this.ready.then(() => {
      this.#linkLabels();
      this.#revalidate();
    });
    return done;
  }

  /** `<label for="this-id">` names the inner control (no `delegatesFocus` in the Light DOM). */
  #linkLabels(): void {
    const labels = Array.from(this.internals?.labels ?? (this.id ? document.querySelectorAll(`label[for="${CSS.escape(this.id)}"]`) : []));
    if (!labels.length) return;
    const target = this.focusTarget;
    const ids = labels.map(label => {
      const el = label as HTMLElement;
      if (!el.id) el.id = uniqueId('ar-label');
      el.addEventListener('click', () => this.focus(), { signal: this.signal });
      return el.id;
    });
    target.setAttribute('aria-labelledby', ids.join(' '));
  }

  // ── Form callbacks ───────────────────────────────────────────────────────

  /** Form reset: restores the first value set (or `emptyValue()`) and clears the touched state. */
  formResetCallback(): void {
    this.#touched = false;
    this.commitValue(this.#default ?? this.emptyValue(), { silent: true });
  }

  /** A surrounding `<fieldset>` or form was disabled or enabled: sets `data-form-disabled` and calls `onDisabledChange()`. */
  formDisabledCallback(disabled: boolean): void {
    this.toggleAttribute('data-form-disabled', disabled);
    this.onDisabledChange(disabled || this.disabled);
  }

  /** Called when the component, or the fieldset around it, is enabled or disabled. */
  protected onDisabledChange(_disabled: boolean): void {}

  /** Back/forward or autofill restore: parses a saved string with `parse()`, or saved `FormData` with `parseFormData()`. */
  formStateRestoreCallback(state: string | File | FormData | null): void {
    if (typeof state === 'string') this.commitValue(this.parse(state), { silent: true });
    else if (typeof FormData !== 'undefined' && state instanceof FormData) this.commitValue(this.parseFormData(state), { silent: true });
  }
}
