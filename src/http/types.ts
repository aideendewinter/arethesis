/**
 * HTTP layer types.
 *
 * @module http/types
 */

import type { HttpError } from './http-error';
import type { DataRecord, DataValue, JsonValue } from '../utils/values';

/** HTTP methods the client accepts. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

/** A header value, or a function evaluated at request time (e.g. a tenant id or request id). */
export type HeaderValue = string | (() => string | undefined | null | Promise<string | undefined | null>);

/** Header names mapped to static or computed values. A value that resolves to `null` or `undefined` removes the header. */
export type HeaderMap = Record<string, HeaderValue>;

/** A body sent as is: a string, `FormData`, `Blob`, `URLSearchParams`, an `ArrayBuffer` or a typed array. */
export type RawBody = string | FormData | Blob | URLSearchParams | ArrayBuffer | ArrayBufferView;

/**
 * A request body. Raw bodies are sent as they are; any other value is sent as
 * JSON: a JSON value, a record from the store or a form, or an object of your
 * own type (`object` admits types declared with `interface`, which have no
 * index signature and so aren't `DataRecord`s).
 */
export type RequestBody = DataValue | RawBody | object;

/** What a request resolves to by default: parsed JSON, a string for non-JSON text, or `undefined` for an empty body. */
export type ResponseData = JsonValue | undefined;

/** Query/path parameter values. Arrays repeat the key; Dates become ISO strings. */
export type ParamValue = string | number | boolean | Date | null | undefined | Array<string | number | boolean>;
/** Path and query parameters, keyed by name. */
export type Params = Record<string, ParamValue>;

/** Retry policy with exponential backoff and jitter. Idempotent methods only, unless `retryNonIdempotent` is set. */
export interface RetryConfig {
  /** Total attempts including the first. @default 3 */
  maxAttempts?: number;
  /** Delay before the first retry in ms; doubles on each attempt. @default 500 */
  baseDelay?: number;
  /** Upper bound for a single delay in ms, including `Retry-After`. @default 10000 */
  maxDelay?: number;
  /** Random extra delay as a fraction (0–1). @default 0.3 */
  jitter?: number;
  /** Status codes worth retrying. @default [408, 425, 429, 500, 502, 503, 504] */
  retryOn?: number[];
  /**
   * Also retry POST and PATCH. Only enable this if your API makes them idempotent
   * (e.g. with an idempotency key). @default false
   */
  retryNonIdempotent?: boolean;
}

/** Options for a raw request made with `app.request()` or `http.request()`. */
export interface RequestConfig {
  /** Absolute URL, or a path resolved against `http.baseUrl`. `:name` segments are filled from `params`. */
  url: string;
  /** @default 'GET' */
  method?: HttpMethod;
  /** Path (`:id`) and query parameters. */
  params?: Params;
  /** JSON-serialized unless it is a `RawBody` (FormData, Blob, URLSearchParams, ArrayBuffer, a typed array or a string). */
  body?: RequestBody;
  /** Extra headers for this request, merged over the global `http.headers`. */
  headers?: HeaderMap;
  /** Milliseconds before the request is aborted with a 408. `0` disables the timeout. @default http.timeout (30000) */
  timeout?: number;
  /** Cancels the request and any pending retry delay. Requests with a signal are not deduplicated. */
  signal?: AbortSignal;
  /** Retry policy for this request, or `false` to disable retries. */
  retry?: RetryConfig | false;
  /** Attach the bearer token. @default true */
  auth?: boolean;
  /** How to read the body. @default 'json' (falls back to text) */
  responseType?: 'json' | 'text' | 'blob' | 'response';
  /** Share identical in-flight GET requests. @default true */
  dedupe?: boolean;
}

/** Maps one field; `path` is a dotted path into the response item. */
export interface FieldMapping {
  /** Dotted path into the source item, e.g. `'profile.image.url'`. */
  path: string;
  /** Converts the value read at `path`. Receives the value and the whole source item. */
  transform?: (value: DataValue, item: DataRecord) => DataValue;
}

/** Extracts related objects into their own type during normalization. */
export interface NestedMapping {
  /** Type of the nested objects, e.g. `'Person'`. */
  type: string;
  /** Path to the nested object or array. Defaults to the mapping key. */
  path?: string;
  /** Mapping applied to each nested item. */
  mapping?: ResponseMapping;
  /** Store ids in the parent (`'ids'`, default) or keep the mapped objects inline (`'keep'`). */
  as?: 'ids' | 'keep';
}

/** How an endpoint's response body becomes store objects. */
export interface ResponseMapping {
  /** Path to the data in the response (`'data'`, `'data.users'`). @default '' (the whole body) */
  dataPath?: string;
  /** Applied to the data at `dataPath` before field mapping. */
  transform?: (data: ResponseData) => DataValue;
  /** `target: 'source.path'` or `target: { path, transform }`. */
  fields?: Record<string, string | FieldMapping>;
  /** Also copy fields that are not listed in `fields`. @default false */
  keepUnmapped?: boolean;
  /** Related objects to normalize into their own types. */
  nested?: Record<string, NestedMapping>;
}

/** Where to find cursor pagination info in a list response, and which query parameters to send. */
export interface PaginationMapping {
  /** Path to the next cursor in the response body, e.g. `'meta.nextCursor'`. */
  cursorPath?: string;
  /** Path to a boolean "has more" flag. Defaults to `nextCursor != null`. */
  hasMorePath?: string;
  /** Path to the total item count. */
  totalCountPath?: string;
  /** Query parameter that carries the cursor. @default 'cursor' */
  cursorParam?: string;
  /** Query parameter that carries the page size. @default 'limit' */
  limitParam?: string;
  /** Query parameter for sort (`field:dir,field:dir`). @default 'sort' */
  sortParam?: string;
}

/** A named endpoint, registered with `defineEndpoint(name, config)`. */
export interface EndpointConfig {
  /** Path relative to `http.baseUrl`; `:name` segments are filled from params. */
  url: string;
  /** @default 'GET' */
  method?: HttpMethod;
  /** Store results as this object type. */
  type?: string;
  /** The response is a list of `type`. */
  list?: boolean;
  /** Extra headers for this endpoint. */
  headers?: HeaderMap;
  /** Maps the response body to store objects. Without it, the body is stored as-is. */
  mapping?: ResponseMapping;
  /** Cursor pagination for list endpoints. */
  pagination?: PaginationMapping;
  /** Retry policy for this endpoint, or `false` to disable retries. */
  retry?: RetryConfig | false;
  /** Attach the bearer token. @default true */
  auth?: boolean;
  /** Timeout in ms for this endpoint. @default http.timeout (30000) */
  timeout?: number;
  /** Route through the batch endpoint. */
  batch?: boolean;
}

/** How `fetch` uses objects already in the store. See `FetchOptions.cache`. */
export type CacheMode = 'network' | 'cache-first' | 'swr';

/** Options for `app.fetch()` and `http.fetchEndpoint()`. */
export interface FetchOptions {
  /**
   * - `network` (default): always request
   * - `cache-first`: return a fresh stored object without a request
   * - `swr`: return the stored object now and revalidate in the background
   */
  cache?: CacheMode;
  /** Cancels the request. */
  signal?: AbortSignal;
  /** Request body, for endpoints that send one. */
  body?: RequestBody;
  /** Extra headers, merged over the endpoint's headers. */
  headers?: HeaderMap;
  /** Populate (or append to) this ListView with the result ids. */
  viewId?: string;
  /** Append to the ListView in `viewId` instead of replacing its ids. @default false */
  append?: boolean;
}

/** What `http.fetchEndpoint()` resolves to. */
export interface FetchResult<T = DataValue> {
  /** Mapped data: an item, or an array for list endpoints. */
  data: T;
  /** Ids written to the store. */
  ids: string[];
  /** Pagination info for list endpoints. */
  page?: {
    /** Cursor for the next page, or `null`. */
    nextCursor: string | null;
    /** Whether another page exists. */
    hasMore: boolean;
    /** Total item count, if the response has one. */
    totalCount?: number;
  };
  /** True if served from the store without a request. */
  fromCache: boolean;
}

/** One attempt of a request, passed to interceptors. */
export interface RequestContext {
  /** Full URL with path and query parameters filled in. Interceptors may change it. */
  url: string;
  /** The `fetch` init. Interceptors may change it. */
  init: RequestInit & {
    /** Resolved headers, including `Authorization` when a token was attached. */
    headers: Record<string, string>;
  };
  /** The original request config. */
  config: RequestConfig;
  /** Retry counter, starting at 0. */
  attempt: number;
}

/** Hooks around every request attempt. */
export interface Interceptors {
  /** Runs before every attempt; may mutate `ctx.init` / `ctx.url`. */
  request?: (ctx: RequestContext) => void | Promise<void>;
  /** Runs on every response; may return a replacement Response. */
  response?: (response: Response, ctx: RequestContext) => Response | void | Promise<Response | void>;
  /** Runs on every failed attempt. */
  error?: (error: HttpError, ctx: RequestContext) => void;
}

/** The batch endpoint, used by `http.batch()` and `batch: true` endpoints. */
export interface BatchConfig {
  /** Batch endpoint URL. */
  url: string;
  /** Operations per request. @default 50 */
  maxOperations?: number;
  /** Coalesce `batch: true` endpoint calls made within this many ms. @default 10 */
  window?: number;
  /** Build the request body. @default `{ operations: [...] }` */
  buildRequest?: (operations: ResolvedBatchOperation[]) => RequestBody;
  /** Read per-operation results from the response. @default the array, or `body.results` */
  parseResponse?: (body: ResponseData) => BatchResult[];
}

/** One operation passed to `http.batch()`. Give either `endpoint` or `url`. */
export interface BatchOperation {
  /** Client id for matching results. Generated if omitted. */
  id?: string;
  /** A registered endpoint name… */
  endpoint?: string;
  /** …or a raw URL. */
  url?: string;
  /** @default the endpoint's method, else 'GET' */
  method?: HttpMethod;
  /** Path and query parameters. */
  params?: Params;
  /** Body of this operation, sent inside the JSON batch request. */
  body?: DataValue;
}

/** A batch operation as sent to the server: an id, a method and a URL relative to `baseUrl`. */
export type ResolvedBatchOperation = {
  /** Client id, echoed back in the matching result. */
  id: string;
  /** HTTP method. */
  method: HttpMethod;
  /** URL with parameters filled in, relative to `baseUrl`. */
  url: string;
  /** Body of this operation. */
  body?: DataValue;
};

/** One result from the batch endpoint. */
export type BatchResult = {
  /** Id of the operation this answers. Results without an id are matched by position. */
  id?: string;
  /** HTTP status of the operation. `0` if the server returned no result for it. */
  status: number;
  /** Response body of the operation. */
  body?: JsonValue;
};

/** The `http` option of `app.init()`. */
export interface HttpConfig {
  /** Prefix for relative endpoint URLs, e.g. `'https://api.example.com'` or `'/api'`. */
  baseUrl?: string;
  /** Headers for every request; function values are evaluated per request. */
  headers?: HeaderMap;
  /** Default retry policy, or `false` to disable retries everywhere. */
  retry?: RetryConfig | false;
  /** Default timeout in ms. @default 30000 */
  timeout?: number;
  /** `fetch` implementation (for tests, SSR or mock backends). */
  fetch?: typeof fetch;
  /** `fetch` credentials mode for every request, e.g. `'include'` for cookies. */
  credentials?: RequestCredentials;
  /** Request, response and error hooks. */
  interceptors?: Interceptors;
  /** Batch endpoint. Required for `http.batch()` and `batch: true` endpoints. */
  batch?: BatchConfig;
  /**
   * Extra origins allowed to receive the bearer token. The `baseUrl` origin and
   * the page origin are always trusted; every other origin is not.
   */
  trustedOrigins?: string[];
}

/** Where tokens are kept: `localStorage`, `sessionStorage`, memory, or any `Storage` object. */
export type TokenStorage = 'local' | 'session' | 'memory' | Storage;

/** The `auth` option of `app.init()`. */
export interface AuthConfig {
  /** Login endpoint. `login()` posts the credentials here as JSON. */
  loginUrl: string;
  /** Refresh endpoint. Receives `{ [refreshBodyField]: refreshToken }` as JSON. */
  refreshUrl: string;
  /** Optional logout endpoint, so the server can revoke the refresh token. */
  logoutUrl?: string;
  /** Where tokens live. @default 'local' */
  storage?: TokenStorage;
  /** Storage key for the access token. @default 'access_token' */
  accessTokenKey?: string;
  /** Storage key for the refresh token. @default 'refresh_token' */
  refreshTokenKey?: string;
  /** Refresh when the token expires within this many seconds. @default 60 */
  refreshThreshold?: number;
  /** Called when the session can't be refreshed. */
  onSessionExpired?: () => void;
  /** Custom token parser (e.g. for opaque tokens with a separate expiry). */
  parseToken?: (token: string) => TokenPayload | null;
  /** Paths to tokens in login/refresh responses. */
  tokenPaths?: {
    /** @default 'access_token' */
    accessToken?: string;
    /** @default 'refresh_token' */
    refreshToken?: string;
  };
  /** Field name for the refresh token in the refresh request body. @default 'refresh_token' */
  refreshBodyField?: string;
  /** `fetch` credentials mode for the login, refresh and logout requests. */
  credentials?: RequestCredentials;
}

/** Decoded token claims. */
export interface TokenPayload {
  /** Expiry, in seconds since the epoch. Tokens without `exp` never expire client-side. */
  exp?: number;
  /** Issued at, in seconds since the epoch. */
  iat?: number;
  /** Subject, usually the user id. */
  sub?: string;
  [claim: string]: JsonValue | undefined;
}
