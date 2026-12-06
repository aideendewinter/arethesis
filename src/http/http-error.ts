/**
 * HttpError: a failed request, with status and parsed body.
 *
 * @module http/http-error
 */

import type { ResponseData } from './types';

/**
 * Why a request failed: `http` (non-2xx response), `network` (no response),
 * `timeout` (the request timed out) or `parse` (the body was not valid JSON).
 */
export type HttpErrorKind = 'http' | 'network' | 'timeout' | 'parse';

/** Extra information for the `HttpError` constructor. */
export interface HttpErrorDetails {
  /** Parsed response body. */
  body?: ResponseData;
  /** Request URL. */
  url?: string;
  /** Request method. */
  method?: string;
  /** Failure kind. @default 'network' if status is 0, else 'http' */
  kind?: HttpErrorKind;
  /** Seconds from a `Retry-After` header. */
  retryAfter?: number;
}

/** A failed request. Thrown by `app.request()`, `app.fetch()` and the `HttpClient`. */
export class HttpError extends Error {
  /** Always `'HttpError'`. */
  override readonly name = 'HttpError';
  /** HTTP status. `0` for network errors, `408` for timeouts. */
  readonly status: number;
  /** Parsed response body (raw text for `parse` errors), if any. */
  readonly body: ResponseData;
  /** Request URL. */
  readonly url?: string;
  /** Request method. */
  readonly method?: string;
  /** Why the request failed. */
  readonly kind: HttpErrorKind;
  /** Seconds from a `Retry-After` header (seconds, or the time left until an HTTP date). */
  readonly retryAfter?: number;

  /**
   * @param message - Error message, usually the status text.
   * @param status - HTTP status, or `0` for network errors.
   * @param details - Body, URL, method, kind and `Retry-After`.
   */
  constructor(message: string, status: number, details: HttpErrorDetails = {}) {
    super(message);
    this.status = status;
    this.body = details.body;
    this.url = details.url;
    this.method = details.method;
    this.kind = details.kind ?? (status === 0 ? 'network' : 'http');
    this.retryAfter = details.retryAfter;
  }

  /** 4xx */
  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500;
  }

  /** 5xx */
  get isServerError(): boolean {
    return this.status >= 500;
  }

  /** The request never got a response. */
  get isNetworkError(): boolean {
    return this.kind === 'network';
  }

  /** The request timed out. */
  get isTimeout(): boolean {
    return this.kind === 'timeout';
  }

  /** Status 401. */
  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  /** A message from the body (`message`, `error`, `detail` or `title`), else the error message. */
  get displayMessage(): string {
    const b = this.body;
    if (b && typeof b === 'object' && !Array.isArray(b)) {
      for (const key of ['message', 'error', 'detail', 'title']) {
        const value = b[key];
        if (typeof value === 'string') return value;
      }
    }
    return this.message;
  }
}
