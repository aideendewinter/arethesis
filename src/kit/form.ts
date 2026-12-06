/**
 * `<a-form>`: progressive enhancement for a plain `<form>`.
 *
 * Wrap an ordinary form. Validation rules come from native attributes
 * (`required`, `type="email"`, `minlength`, `maxlength`, `min`, `max`,
 * `pattern`) plus `data-rules` (JSON) for anything else, including async
 * validators. Submitting validates every field, shows an accessible error
 * summary, sends the data to an endpoint, maps server-side field errors
 * (HTTP 422 `{ errors: { field: message } }`) back onto the inputs, and writes
 * the result to the store.
 *
 * ```html
 * <a-form data-endpoint="createAccount" data-type="Account">
 *   <form>
 *     <div data-error-summary hidden></div>
 *     <label>Email <input name="email" type="email" required></label>
 *     <label>Username <input name="username" required minlength="3"
 *            data-rules='[{"type":"usernameAvailable"}]'></label>
 *     <button>Create account</button>
 *   </form>
 * </a-form>
 * ```
 *
 * Events: `submit-success` (detail `{ data, result }`), `submit-error` (detail `{ error }`).
 * Without `data-endpoint`, it emits `submit-valid` (detail `{ data }`) with the values instead.
 *
 * @module kit/form
 */

import { Component } from '../components/component';
import { defineComponent } from '../components/decorators';
import { getRuntime } from '../components/runtime';
import type { BindConfig, FieldBindConfig, FieldValidationConfig, ValidationRule } from '../binding/types';
import type { BindingHandle } from '../binding/data-binder';
import type { StoredObject } from '../data/types';
import type { ResponseData } from '../http/types';
import type { DataRecord, JsonObject, JsonValue } from '../utils/values';
import { HttpError } from '../http/http-error';
import { isFormAssociated } from '../binding/data-binder';

/** Detail of the `submit-success` event. */
export interface FormSubmitSuccessDetail {
  /** The values that were sent. */
  data: DataRecord;
  /** The response, as stored, or `undefined` for an empty response. */
  result: DataRecord | undefined;
}

/** Detail of the `submit-error` event. */
export interface FormSubmitErrorDetail {
  /** Why it failed: an `HttpError` from the server, or an `Error` such as an unknown endpoint. */
  error: Error;
}

/** Detail of the `submit-valid` event. */
export interface FormSubmitValidDetail {
  /** The valid values. */
  data: DataRecord;
}

const isJsonObject = (value: ResponseData | JsonValue): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Form-associated custom elements (such as `<a-combobox>`) count as controls too. */
type Control = (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | (HTMLElement & { name: string; value: string; required: boolean; type?: string; labels?: NodeListOf<HTMLLabelElement> }));

/**
 * `<a-form>`: wraps a `<form>` to add validation, an error summary,
 * submission to an endpoint and server-side error mapping.
 *
 * Events: `submit-success` (`{ data, result }`), `submit-error`
 * (`{ error }`) and `submit-valid` (`{ data }`, without `data-endpoint`).
 */
export class Form extends Component {
  #handle: BindingHandle | null = null;
  #form: HTMLFormElement | null = null;
  #submitting = false;
  /** Whether the form holds the `data-source` object's values (false while it's still being fetched). */
  #filled = true;

  protected override onConnected(): void {
    this.#form = this.querySelector('form');
    if (!this.#form) {
      console.error('<a-form> needs a <form> child');
      return;
    }
    this.#form.noValidate = true;
    this.#bindForm();
    this.listen(this.#form, 'submit', (e: Event) => {
      e.preventDefault();
      void this.submit();
    });
  }

  /** Values of every named field. */
  values(): DataRecord {
    return this.#handle?.values() ?? {};
  }

  /** Validate every field; resolves to whether the form is valid. */
  async validate(): Promise<boolean> {
    return (await this.#handle?.validate())?.valid ?? true;
  }

  #controls(): Control[] {
    return Array.from(this.#form?.elements ?? []).filter((el): el is Control =>
      (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement || isFormAssociated(el)) &&
      !!(el as Control).name && (el as Control).type !== 'submit' && (el as Control).type !== 'button');
  }

  #rulesFor(control: Control): ValidationRule[] {
    const rules: ValidationRule[] = [];
    if (control.required) rules.push({ type: 'required' });
    if (control instanceof HTMLInputElement) {
      if (control.type === 'email') rules.push({ type: 'email' });
      if (control.type === 'url') rules.push({ type: 'url' });
      if (control.type === 'tel') rules.push({ type: 'phone' });
      if (control.minLength > 0) rules.push({ type: 'minLength', params: { min: control.minLength } });
      if (control.maxLength > 0 && control.hasAttribute('maxlength')) rules.push({ type: 'maxLength', params: { max: control.maxLength } });
      if (control.min !== '' && control.type !== 'date') rules.push({ type: 'min', params: { min: Number(control.min) } });
      if (control.max !== '' && control.type !== 'date') rules.push({ type: 'max', params: { max: Number(control.max) } });
      if (control.pattern) rules.push({ type: 'pattern', params: { pattern: `^(?:${control.pattern})$` } });
    }
    if (control instanceof HTMLTextAreaElement && control.minLength > 0) rules.push({ type: 'minLength', params: { min: control.minLength } });
    const extra = control.getAttribute('data-rules');
    if (extra) {
      try {
        rules.push(...(JSON.parse(extra) as ValidationRule[]));
      } catch {
        console.error(`<a-form>: invalid data-rules on "${control.name}"`);
      }
    }
    return rules;
  }

  #bindForm(): void {
    const fields: Record<string, FieldBindConfig> = {};
    for (const control of this.#controls()) {
      if (control.name in fields) continue;
      const rules = this.#rulesFor(control);
      const label = control.labels?.[0]?.textContent?.trim().replace(/\s*\*$/, '');
      const validation: FieldValidationConfig | undefined = rules.length ? { rules, label } : undefined;
      fields[control.name] = {
        selector: `[name="${control.name}"]`,
        inputType: control instanceof HTMLInputElement && control.type === 'checkbox' ? 'checkbox'
          : control.hasAttribute('data-rich-text') ? 'rich-text' : undefined,
        validation,
      };
      if (control.required) control.setAttribute('aria-required', 'true');
    }
    const config: BindConfig = {
      fields,
      showErrorSummary: '[data-error-summary]',
      validateOn: ['blur', 'change'],
    };
    const source = this.getAttribute('data-source');
    const stored = source?.includes(':') ? getRuntime().store.getData(source.slice(0, source.indexOf(':')), source.slice(source.indexOf(':') + 1)) : undefined;
    this.#filled = !source?.includes(':') || stored !== undefined;
    const initial = source?.includes(':')
      ? stored ?? {}
      : Object.fromEntries(this.#controls().map(c => [c.name, c instanceof HTMLInputElement && c.type === 'checkbox' ? c.checked : c.value]));
    this.#handle = getRuntime().binder.bind(this.#form!, initial, config);
  }

  /**
   * The `data-source` object arrived (the base Component fetches it when it
   * isn't in the store). Fill the form once; later changes don't overwrite
   * what the user is typing.
   */
  protected override onBind(obj: StoredObject): void {
    if (this.#filled || !this.#handle) return;
    this.#filled = true;
    this.#handle.update(obj.data);
  }

  /** Validate and submit. */
  async submit(): Promise<void> {
    if (this.#submitting || !this.#handle || !this.#form) return;
    const button = this.#form.querySelector<HTMLButtonElement>('button:not([type=button]), [type=submit]');
    this.#submitting = true;
    this.#form.setAttribute('aria-busy', 'true');
    button?.setAttribute('aria-disabled', 'true');
    try {
      const result = await this.#handle.validate();
      if (!result.valid) {
        this.querySelector<HTMLElement>('[data-error-summary] a')?.focus();
        return;
      }
      const data = this.#handle.values();
      const endpoint = this.getAttribute('data-endpoint');
      if (!endpoint) {
        this.emit<FormSubmitValidDetail>('submit-valid', { data });
        return;
      }
      await this.#send(endpoint, data);
    } finally {
      this.#submitting = false;
      this.#form.removeAttribute('aria-busy');
      button?.removeAttribute('aria-disabled');
    }
  }

  async #send(endpointName: string, data: DataRecord): Promise<void> {
    const app = getRuntime();
    const source = this.getAttribute('data-source');
    const id = source?.slice(source.indexOf(':') + 1);
    try {
      const endpoint = app.http.getEndpoint(endpointName);
      if (!endpoint) throw new Error(`<a-form>: unknown endpoint "${endpointName}"`);
      const response = await app.http.request<ResponseData>({
        url: endpoint.url,
        method: endpoint.method ?? (id ? 'PATCH' : 'POST'),
        params: id ? { id } : {},
        body: data,
        retry: endpoint.retry,
      });
      const result = response === undefined ? undefined : app.http.ingest<DataRecord>({ ...endpoint, type: endpoint.type ?? this.getAttribute('data-type') ?? undefined, list: false }, response).data;
      this.emit<FormSubmitSuccessDetail>('submit-success', { data, result });
      if (this.hasAttribute('data-reset')) {
        this.#form!.reset();
        this.#bindForm();
      }
    } catch (error) {
      if (error instanceof HttpError && (error.status === 422 || error.status === 400)) this.#showServerErrors(error.body);
      this.emit<FormSubmitErrorDetail>('submit-error', { error: error instanceof Error ? error : new Error(String(error)) });
    }
  }

  /** Show `{ errors: { field: message | messages } }` from a 400 or 422 response on the inputs. */
  #showServerErrors(body: ResponseData): void {
    const errors = isJsonObject(body) ? body.errors : undefined;
    if (errors === undefined || !isJsonObject(errors)) return;
    const { binder } = getRuntime();
    for (const [field, message] of Object.entries(errors)) {
      const text = Array.isArray(message) ? message.join(' ') : typeof message === 'string' ? message : null;
      const control = this.#form!.querySelector(`[name="${field}"]`);
      if (control && text !== null) binder.showFieldError(control, { field, rule: 'server', message: text });
    }
    (this.#form!.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus();
  }

  protected override onDisconnected(): void {
    if (this.#form) getRuntime().binder.unbind(this.#form);
    this.#handle = null;
  }
}

/** Define `<a-form>` (idempotent). `import 'arethesis/components/form'` calls this. */
export function defineForm(): void {
  defineComponent({ tag: 'a-form' })(Form);
}
