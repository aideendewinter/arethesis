# HTTP and authentication

Arethesis talks to your API through named endpoints. An endpoint says where the data lives, how to map the response, and which type to store it as. When you call it, the result goes straight into the [store](data.md), and every component showing those objects updates. For anything else, `app.request()` gives you a plain request with the same retries, timeouts, auth and interceptors.

Authentication is optional. Give `init()` an `auth` config and the client attaches a bearer token, refreshes it before it expires, and retries once after a `401`.

Everything on this page is exported from both `arethesis` and `arethesis/core`. The classes are `HttpClient`, `HttpError` and `AuthManager`; the rest are types.

## Configuration

Configure HTTP once, in `init()`:

```ts
import { getArethesis } from 'arethesis';

const app = getArethesis();

await app.init({
  http: {
    baseUrl: 'https://api.example.com',
    headers: {
      'X-Client': 'web',
      'X-Tenant': () => currentTenant(),     // evaluated per request
      'X-Request-Id': () => crypto.randomUUID(),
    },
    timeout: 30_000,
    retry: { maxAttempts: 3, baseDelay: 500, maxDelay: 10_000 },
    trustedOrigins: ['https://files.example.com'], // also receive the bearer token
    interceptors: {
      request: ctx => { /* change ctx.init or ctx.url */ },
      response: (res, ctx) => res,
      error: (err, ctx) => report(err),
    },
    fetch: customFetch, // for tests, SSR or mock backends
  },
});
```

Every request sends `Accept: application/json`, then the global `headers`, then the endpoint's or request's own headers. A header function can be async. If it returns `null` or `undefined`, the header is left out, which also lets a request remove a global header.

You can change global headers later:

```ts
app.http.setHeader('Accept-Language', () => document.documentElement.lang);
app.http.removeHeader('X-Client');
```

## Requests

`app.request()` makes one request and resolves with the parsed body:

```ts
const people = await app.request({ url: '/people', params: { team: 'core', tags: ['a', 'b'] } });
// GET https://api.example.com/people?team=core&tags=a&tags=b

await app.request({ url: '/people/:id', method: 'PATCH', params: { id: 42 }, body: { name: 'Alice' } });
// PATCH https://api.example.com/people/42
```

- Relative URLs are joined to `baseUrl`. Absolute URLs (`https://…`, `//…`) are used as they are.
- `:name` path segments are filled from `params` and URL-encoded. The other params become the query string. Arrays repeat the key, dates become ISO strings, and `null` or `undefined` values are skipped. A `:name` without a matching param is left in the URL, so ports like `:8080` are safe.
- Bodies are sent as JSON (with `Content-Type: application/json`) unless they are `FormData`, `Blob`, `URLSearchParams`, an `ArrayBuffer`, a typed array or a string. Those are sent as they are. The body type is [`RequestBody`](#rawbody-requestbody-and-responsedata): a JSON value, a store or form record (dates become ISO strings), any object of your own type, or a raw body.
- Without a type argument, `request()` resolves to `JsonValue | undefined` (`ResponseData`). Pass the type you expect, as in `request<Person>(…)`, or `request<Blob>(…)` with `responseType: 'blob'`.
- Responses are read as JSON when the `Content-Type` says so or the text starts with `{`, `[` or `"`. Other text resolves as a string. Empty bodies, `204`, `205` and `HEAD` responses resolve to `undefined`. Invalid JSON throws an `HttpError` with `kind: 'parse'`.
- Set `responseType` to `'text'`, `'blob'` or `'response'` (the raw `Response`) to read the body yourself.

```ts
const csv = await app.request<string>({ url: '/reports/:id.csv', params: { id: 7 }, responseType: 'text' });
const file = await app.request<Blob>({ url: '/files/:id', params: { id: 3 }, responseType: 'blob' });

const form = new FormData();
form.append('avatar', input.files![0]);
await app.request({ url: '/me/avatar', method: 'POST', body: form });
```

### Deduplication

Identical GET requests that are in flight at the same time share one network request. "Identical" means the same final URL, the same `responseType`, the same `auth` setting and the same request headers (header functions match only if they're the same function). Requests with a `body` or a `signal` are never shared. Turn it off for one request with `dedupe: false`.

### Timeouts

Each attempt is aborted after `timeout` milliseconds (default 30000, from `http.timeout`), including the time spent reading the body. A timeout throws an `HttpError` with `status: 408` and `kind: 'timeout'`, and counts as retryable. Set `timeout: 0` to wait forever.

### Cancelling

Pass an `AbortSignal` to cancel a request, including any retry delay it's waiting on:

```ts
const controller = new AbortController();
const results = app.request({ url: '/search', params: { q }, signal: controller.signal });
controller.abort();
```

A cancelled request rejects with the signal's reason (usually a `DOMException` named `AbortError`), not an `HttpError`. It's never retried and isn't reported to `onError` listeners.

### Retries

Only idempotent methods (GET, HEAD, PUT, DELETE, OPTIONS) are retried. They're retried on network errors, timeouts and the statuses in `retryOn` (`408, 425, 429, 500, 502, 503, 504` by default), with exponential backoff and jitter. The delay before retry `n` (starting at 0) is `baseDelay * 2^n`, plus up to `jitter` times that at random, capped at `maxDelay`.

If the response has a `Retry-After` header, that delay is used instead, still capped at `maxDelay`. Both forms work: a number of seconds (`Retry-After: 120`) or an HTTP date (`Retry-After: Wed, 21 Oct 2026 07:28:00 GMT`).

POST and PATCH are retried only with `retryNonIdempotent: true`. Use that only when your API deduplicates them, for example with an idempotency key:

```ts
await app.request({
  url: '/payments',
  method: 'POST',
  body: payment,
  headers: { 'Idempotency-Key': crypto.randomUUID() },
  retry: { retryNonIdempotent: true, maxAttempts: 5 },
});
```

Retry settings merge in this order: the defaults, then `http.retry`, then the endpoint's or request's `retry`. `retry: false` on a request turns retries off for that request. `http.retry: false` turns them off everywhere, and a per-request `retry` can't turn them back on.

Parse errors are never retried.

### Interceptors

Interceptors run around every attempt, including retries:

```ts
await app.init({
  http: {
    interceptors: {
      request: async ctx => {
        ctx.init.headers['X-Attempt'] = String(ctx.attempt);
      },
      response: (response, ctx) => {
        if (response.headers.get('X-Deprecated')) console.warn('Deprecated:', ctx.url);
        // return nothing to keep the response, or a new Response to replace it
      },
      error: (error, ctx) => {
        if (error.isServerError) monitoring.report(error, { url: ctx.url, attempt: ctx.attempt });
      },
    },
  },
});
```

- `request` runs before `fetch`, after headers are resolved and the token is attached. It can change `ctx.url` and `ctx.init`.
- `response` runs on every response, before the status is checked. Return a `Response` to replace it.
- `error` runs on every failed attempt, so a request that's retried twice and then fails calls it three times. It doesn't run for cancelled requests.

### Listening for errors

`app.http.onError()` reports every failed attempt (HTTP errors, network errors, timeouts and parse errors), and every failed operation of an automatically batched endpoint call. Cancelled requests aren't reported. It returns a function that stops listening:

```ts
const stop = app.http.onError(error => {
  if (error.isNetworkError) showBanner('You seem to be offline.');
});
```

The [toast kit](kit/toast.md) can show these for you with `connectToasts`.

## Endpoints

An endpoint is a named request that writes its result to the store. Register it with `defineEndpoint()`, or pass `endpoints` to `init()`:

```ts
import { defineEndpoint } from 'arethesis';

defineEndpoint('getPerson', { url: '/people/:id', type: 'Person' });

defineEndpoint('listPeople', {
  url: '/people',
  type: 'Person',
  list: true,
  mapping: {
    dataPath: 'data',
    fields: {
      id: 'id',
      name: 'fullName',
      avatar: 'profile.image.url',
      hiredAt: { path: 'employment.start', transform: v => new Date(v as string) },
    },
    nested: {
      team: { type: 'Team', path: 'team', mapping: { fields: { id: 'teamId', name: 'teamName' } } },
    },
  },
  pagination: { cursorPath: 'meta.nextCursor', totalCountPath: 'meta.total' },
});

const people = await app.fetch('listPeople', { team: 'core' });
const alice = await app.fetch('getPerson', { id: 42 });
```

`app.fetch(name, params, options)` resolves with the mapped data: one object, or an array for list endpoints. To also get the ids and pagination info, use `app.http.fetchEndpoint()`, which resolves with a [`FetchResult`](#fetchresult).

You can pass an `EndpointConfig` object instead of a name for one-off calls.

Without a `type`, the response is mapped and returned but nothing is stored (nested objects are still stored under their own types).

### Response mapping

`mapping` turns a response body into store objects, in this order:

1. `dataPath` picks the data out of the body (`'data'`, `'data.users'`). Without it, the whole body is used.
2. `transform(data)` runs on that data.
3. For a list endpoint, each item is mapped. Otherwise the data is mapped as one item.
4. `fields` maps each target field to a dotted source path, or to `{ path, transform }`. Without `fields`, items are copied as they are. With `keepUnmapped: true`, items are copied and `fields` are applied on top.
5. `nested` pulls related objects into their own type.

`list: true` marks a list endpoint. Without it, a response whose data is an array is treated as a list anyway.

```ts
import type { JsonObject } from 'arethesis';

defineEndpoint('searchPeople', {
  url: '/search',
  type: 'Person',
  list: true,
  mapping: {
    dataPath: 'hits',
    transform: hits => (hits as Array<{ _source: JsonObject }>).map(h => h._source),
    keepUnmapped: true,
    fields: { name: { path: 'name', transform: v => String(v).trim() } },
  },
});
```

### Nested normalization

`nested` keeps related objects in the store exactly once. Each nested object (or array of objects) is mapped, stored under its own `type`, and replaced in the parent by its id (or an array of ids):

```ts
defineEndpoint('getProject', {
  url: '/projects/:id',
  type: 'Project',
  mapping: {
    nested: {
      owner: { type: 'Person' },                        // project.owner → 'Person' id
      members: { type: 'Person', path: 'team.members' }, // array → array of ids
      client: { type: 'Company', as: 'keep' },          // stored, and also kept inline
    },
  },
});
```

`path` defaults to the key. With `as: 'keep'`, the mapped object stays inline in the parent as well. Nested mappings can have their own `fields` and `nested`, to any depth. Nested objects are written in the same store batch as the parent, so subscribers see one update.

### Pagination

List endpoints work with [ListViews](data.md). The view sends its page size, cursor and sort as query parameters, and reads the next cursor, the "has more" flag and the total count from the response:

```ts
defineEndpoint('listTasks', {
  url: '/tasks',
  type: 'Task',
  list: true,
  mapping: { dataPath: 'items' },
  pagination: {
    cursorPath: 'meta.next',
    hasMorePath: 'meta.hasMore',
    totalCountPath: 'meta.total',
    cursorParam: 'after',   // default 'cursor'
    limitParam: 'per_page', // default 'limit'
    sortParam: 'order',     // default 'sort'
  },
});

const view = app.list({ type: 'Task', endpoint: 'listTasks', filters: { status: 'open' }, pageSize: 50 });
await app.listViews.load(view);     // GET /tasks?status=open&per_page=50
await app.listViews.loadMore(view); // GET /tasks?status=open&per_page=50&after=<cursor>
```

- The filters become query parameters.
- Sort is sent as `field:dir,field:dir`, for example `sort=name:asc,createdAt:desc`.
- An empty or missing cursor means there's no next page. Without `hasMorePath`, "has more" means "there is a next cursor".
- A ListView only has more pages when the response gives a next cursor, because the cursor is how the next page is requested. Without a `pagination` config, `loadMore` does nothing. `FetchResult.page.hasMore` from `fetchEndpoint` still reports what the response says, and without a `pagination` config it's `true` when a page comes back full (as many items as the `limit` param).

To fill a ListView from your own call, pass `viewId` (and `append: true` to add a page):

```ts
await app.http.fetchEndpoint('listTasks', { limit: 50 }, { viewId: view.id });
```

### Cache modes

By default, `fetch` always makes a request. For single-object GET endpoints with a `type`, called with an `id` param, you can read from the store first:

```ts
await app.fetch('getPerson', { id: 42 }, { cache: 'cache-first' }); // fresh store copy, or the network
await app.fetch('getPerson', { id: 42 }, { cache: 'swr' });         // store copy now, revalidate in the background
```

| Mode | Stored and fresh | Stored, not fresh | Not stored |
| --- | --- | --- | --- |
| `network` (default) | request | request | request |
| `cache-first` | return it, no request | request | request |
| `swr` | return it, refetch in background | return it, refetch in background | request |

"Fresh" is the object's store status. Objects go stale after their type's `ttl`, or when invalidated; see [Data](data.md). During a background refetch the object's status is `'updating'`, and `'error'` if the refetch fails. When a result comes from the store, `FetchResult.fromCache` is `true`. List endpoints always make a request.

### Batching

If your API has a batch endpoint, you can send many operations in one request:

```ts
await app.init({ http: { baseUrl: '/api', batch: { url: '/batch', maxOperations: 50 } } });

const results = await app.http.batch([
  { endpoint: 'getPerson', params: { id: 1 } },
  { endpoint: 'getPerson', params: { id: 2 } },
  { url: '/tasks/:id', method: 'DELETE', params: { id: 9 } },
]);
// POST /api/batch
// { "operations": [{ "id": "b1", "method": "GET", "url": "/people/1" }, …] }
```

- Each operation gets an id (`b1`, `b2`, …) unless you give one. Its URL is made relative to `baseUrl`.
- More than `maxOperations` operations are split into several requests, sent one after the other.
- The server should answer with an array of `{ id, status, body }`, or `{ results: [...] }`. Results are matched by id, or by position when they have no id. An operation with no result gets `status: 0`.
- Successful results (2xx) for typed endpoints are written to the store. `batch()` resolves with every result, failed ones included.
- The batch request is a POST. It's retried only if every operation in it is idempotent.

Mark an endpoint `batch: true` and its calls are batched automatically: calls made within `batch.window` ms (default 10) are coalesced into one request. Each call resolves or rejects on its own. A non-2xx result rejects with an `HttpError` that carries the operation's status and body, and is reported to `onError` listeners. Calls whose body is `FormData`, `URLSearchParams` or binary can't travel inside a JSON batch, so they're sent as normal requests. A `signal` passed to `fetch` works: aborting it rejects the call with the abort reason and drops the operation if the batch hasn't been sent yet. Batched calls don't use the endpoint's `headers`, `retry` or `timeout`, or the `headers` you pass to `fetch`, because operations in a batch have no headers of their own; the batch request uses the global settings.

```ts
defineEndpoint('getPerson', { url: '/people/:id', type: 'Person', batch: true });

// One POST /api/batch with three operations:
const [a, b, c] = await Promise.all([1, 2, 3].map(id => app.fetch('getPerson', { id })));
```

For a different wire format, give `buildRequest` and `parseResponse`:

```ts
batch: {
  url: '/$batch',
  buildRequest: ops => ({ requests: ops.map(o => ({ id: o.id, method: o.method, url: o.url, body: o.body })) }),
  parseResponse: body => (body as { responses: BatchResult[] }).responses,
},
```

## Errors

Every failure throws an `HttpError`:

```ts
import { HttpError } from 'arethesis';

try {
  await app.request({ url: '/people/:id', method: 'DELETE', params: { id } });
} catch (err) {
  if (!(err instanceof HttpError)) throw err; // e.g. an AbortError
  if (err.status === 404) return;             // already gone
  if (err.isNetworkError) queueForLater();
  else toast.error(err.displayMessage);
}
```

| Kind | When | `status` | `body` |
| --- | --- | --- | --- |
| `http` | The server answered with a non-2xx status | the status | parsed body, if any |
| `network` | `fetch` failed: offline, DNS, CORS | `0` | none |
| `timeout` | The attempt took longer than `timeout` | `408` | none |
| `parse` | A response body was not valid JSON | the response status | the raw text |

`displayMessage` reads a `message`, `error`, `detail` or `title` string from the body, in that order, so you can show your API's message to the user. It falls back to the error message (the status text).

## Authentication

```ts
await app.init({
  http: { baseUrl: 'https://api.example.com' },
  auth: {
    loginUrl: '/auth/login',
    refreshUrl: '/auth/refresh',
    logoutUrl: '/auth/logout',
    storage: 'local',          // 'local' | 'session' | 'memory' | a Storage object
    refreshThreshold: 60,      // refresh when the token expires within 60s
    onSessionExpired: () => location.assign('/login'),
    tokenPaths: { accessToken: 'access_token', refreshToken: 'refresh_token' },
  },
});

const user = await app.login({ email, password }); // response body, or null if it failed
app.auth?.isAuthenticated();
app.auth?.getUser();  // decoded JWT claims
await app.logout();
```

Auth URLs are resolved against `baseUrl` and requested with the `http.fetch` implementation, but without interceptors or retries.

### Logging in and out

`app.login(credentials)` posts the credentials as JSON to `loginUrl`. On a 2xx response it reads the tokens at `tokenPaths`, stores them, emits `login` and resolves with the response body. It resolves with `null` if the request fails, the status isn't 2xx, or the response has no access token. Afterwards it reconnects real-time services so they pick up the new token.

`app.logout()` disconnects real-time services, posts to `logoutUrl` (if set) with the access token as a bearer token and the refresh token in the body, then clears the tokens, the store, the list views and the IndexedDB cache, so the next person on the device sees nothing. The local logout happens even if the server can't be reached.

`app.auth.login()` and `app.auth.logout()` do only the token part.

### Refresh

- Before each request to a trusted URL, the client asks for a valid token. If it expires within `refreshThreshold` seconds, it's refreshed first. Concurrent requests share one refresh.
- The refresh posts `{ refresh_token: … }` (the field name is `refreshBodyField`) to `refreshUrl`, and reads new tokens at `tokenPaths`. If the response has no refresh token, the old one is kept.
- A `401` triggers one refresh and one retry of that request. It doesn't count as a retry attempt.
- The session only ends when the refresh endpoint rejects the refresh token with `400`, `401` or `403`. Then the tokens are cleared, `expired` is emitted and `onSessionExpired` is called. The session also ends if a token needs refreshing and there's no refresh token stored.
- Being offline never logs anyone out. If the refresh fails for any other reason, the old token is used for as long as it's still valid.
- Tokens are decoded as JWTs to read `exp`. A token without `exp`, or an opaque token, never counts as expired and is never refreshed ahead of time. Give `parseToken` to read the expiry of opaque tokens some other way.

```ts
auth: {
  loginUrl: '/auth/login',
  refreshUrl: '/auth/refresh',
  // Opaque tokens: the server returns "<token>.<unix expiry>"
  parseToken: token => ({ exp: Number(token.split('.').pop()) }),
}
```

### Storage

| `storage` | Tokens live in | Survives reload | Shared between tabs |
| --- | --- | --- | --- |
| `'local'` (default) | `localStorage` | yes | yes, and changes are synced |
| `'session'` | `sessionStorage` | yes | no |
| `'memory'` | a private map | no | no |
| a `Storage` object | that object | depends | no automatic sync |

If the chosen storage isn't available (for example, `localStorage` is blocked), tokens are kept in memory. Tokens are stored under `accessTokenKey` and `refreshTokenKey`.

With `'local'` storage, logging in, refreshing or logging out in another tab emits `change` in this one, so you can update the UI:

```ts
app.auth?.on('change', ({ authenticated }) => {
  if (!authenticated) location.assign('/login');
});
```

See [Security](security.md) for the trade-offs of keeping tokens in `localStorage`.

### Trusted origins

The bearer token is only attached to requests for the page's origin, the `baseUrl` origin and the origins in `trustedOrigins`. Requests to other origins go out without it, so a stray absolute URL never leaks the token. Pass `auth: false` on an endpoint or request to leave the token off even for a trusted origin, for example for a public endpoint or a presigned upload URL:

```ts
await app.request({ url: presignedUrl, method: 'PUT', body: file, auth: false });
```

The same check guards the token sent to real-time connections.

## API reference

### HttpClient

```ts
class HttpClient {
  constructor(config?: HttpConfig);
  readonly baseUrl: string;
  configure(config: HttpConfig): void;
  connect(deps: { store?: ObjectStore; listViews?: ListViewRegistry; auth?: AuthManager | null }): void;
  setHeader(name: string, value: HeaderValue): void;
  removeHeader(name: string): void;
  defineEndpoint(name: string, config: EndpointConfig): EndpointConfig;
  getEndpoint(name: string): EndpointConfig | undefined;
  resolveUrl(url: string): string;
  buildUrl(url: string, params?: Params): string;
  isTrustedUrl(url: string): boolean;
  request<T = ResponseData>(config: RequestConfig): Promise<T>;
  fetchEndpoint<T = DataValue>(ref: string | EndpointConfig, params?: Params, options?: FetchOptions): Promise<FetchResult<T>>;
  ingest<T = DataValue>(endpoint: EndpointConfig, body: ResponseData, params?: Params, options?: Pick<FetchOptions, 'viewId' | 'append'>): FetchResult<T>;
  loadListView(view: ListView, options: { append: boolean; signal?: AbortSignal }): Promise<{ ids: string[]; page: PageInfo }>;
  batch(operations: BatchOperation[]): Promise<BatchResult[]>;
  onError(listener: (error: HttpError) => void): () => void;
}
```

Exported from `arethesis` and `arethesis/core`. The app's client is `app.http`; `init()` configures it and connects it to the store, list views and auth manager. You only create one yourself for a separate API or for tests.

| Member | Description |
| --- | --- |
| `baseUrl` | The configured `baseUrl`, or `''`. |
| `configure(config)` | Merge configuration. Headers are merged; every other option replaces the old value. |
| `connect(deps)` | Wire the store, list views and auth manager. Done by `init()`. |
| `setHeader(name, value)` | Set a global header. `value` is a string or a function evaluated per request. |
| `removeHeader(name)` | Remove a global header. |
| `defineEndpoint(name, config)` | Register a named endpoint. Returns the config. A second call with the same name replaces it. |
| `getEndpoint(name)` | The endpoint registered under `name`, if any. |
| `resolveUrl(url)` | Join a relative URL to `baseUrl`. Absolute and protocol-relative URLs are returned unchanged. |
| `buildUrl(url, params)` | Fill `:name` segments, append the other params as a query string and resolve against `baseUrl`. |
| `isTrustedUrl(url)` | Whether the bearer token may be sent to `url`. |
| `request(config)` | Make a request with retries. Resolves with the body, rejects with an `HttpError`. Same as `app.request()`. |
| `fetchEndpoint(ref, params, options)` | Call an endpoint, map the response and write it to the store. Throws if the name isn't registered. |
| `ingest(endpoint, body, params, options)` | Map a response body you already have (from a socket, a server-rendered payload, a test) and write it to the store, exactly as `fetchEndpoint` would. |
| `loadListView(view, options)` | The page loader for ListViews. Wired up by `init()`. |
| `batch(operations)` | Send operations through the batch endpoint. Throws if `http.batch` isn't configured. |
| `onError(listener)` | Listen for failed attempts. Returns an unsubscribe function. |

```ts
// Seed the store from data embedded in the page
const initial = JSON.parse(document.getElementById('people-data')!.textContent!) as JsonValue;
app.http.ingest(app.http.getEndpoint('listPeople')!, initial);
```

### HttpConfig

The `http` option of `init()`, and the `HttpClient` constructor argument.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `baseUrl` | `string` | `''` | Prefix for relative URLs, e.g. `'https://api.example.com'` or `'/api'`. |
| `headers` | `HeaderMap` | `{}` | Headers for every request. Function values are evaluated per request. |
| `retry` | `RetryConfig \| false` | see `RetryConfig` | Default retry policy. `false` disables retries everywhere. |
| `timeout` | `number` | `30000` | Timeout per attempt, in ms. `0` disables it. |
| `fetch` | `typeof fetch` | `globalThis.fetch` | `fetch` implementation, for tests, SSR or mock backends. Also used by auth and the template loader. |
| `credentials` | `RequestCredentials` | browser default | `fetch` credentials mode, e.g. `'include'` to send cookies cross-origin. |
| `interceptors` | `Interceptors` | none | Request, response and error hooks. |
| `batch` | `BatchConfig` | none | Batch endpoint. Required for `batch()` and `batch: true` endpoints. |
| `trustedOrigins` | `string[]` | `[]` | Extra origins that receive the bearer token. The page origin and the `baseUrl` origin are always trusted. |

### RequestConfig

The argument of `app.request()` and `http.request()`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | required | Absolute URL or a path relative to `baseUrl`. `:name` segments are filled from `params`. |
| `method` | `HttpMethod` | `'GET'` | HTTP method. |
| `params` | `Params` | `{}` | Path and query parameters. |
| `body` | `RequestBody` | none | JSON-serialized unless it's a `RawBody`: `FormData`, `Blob`, `URLSearchParams`, an `ArrayBuffer`, a typed array or a string. |
| `headers` | `HeaderMap` | none | Extra headers, merged over the global ones. |
| `timeout` | `number` | `http.timeout` | Timeout per attempt, in ms. `0` disables it. |
| `signal` | `AbortSignal` | none | Cancels the request and any pending retry. |
| `retry` | `RetryConfig \| false` | `http.retry` | Retry policy for this request, or `false` for none. |
| `auth` | `boolean` | `true` | Attach the bearer token (trusted origins only). |
| `responseType` | `'json' \| 'text' \| 'blob' \| 'response'` | `'json'` | How to read the body. `'json'` falls back to text for non-JSON responses. `'response'` returns the raw `Response`. |
| `dedupe` | `boolean` | `true` | Share identical in-flight GET requests. See [Deduplication](#deduplication). |

### EndpointConfig

Registered with `defineEndpoint(name, config)` (from `arethesis` or `arethesis/core`), `app.defineEndpoint()`, `app.http.defineEndpoint()`, or the `endpoints` option of `init()`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | required | Path relative to `baseUrl`, or an absolute URL. `:name` segments are filled from params. |
| `method` | `HttpMethod` | `'GET'` | HTTP method. |
| `type` | `string` | none | Store results as this type. Without it, nothing but nested objects is stored. |
| `list` | `boolean` | array check | The response is a list of `type`. If unset, an array response is treated as a list. |
| `headers` | `HeaderMap` | none | Extra headers for this endpoint. |
| `mapping` | `ResponseMapping` | none | How to map the response. Without it, the body is stored as it is. |
| `pagination` | `PaginationMapping` | none | Cursor pagination for list endpoints. |
| `retry` | `RetryConfig \| false` | `http.retry` | Retry policy, or `false` for none. |
| `auth` | `boolean` | `true` | Attach the bearer token. |
| `timeout` | `number` | `http.timeout` | Timeout per attempt, in ms. |
| `batch` | `boolean` | `false` | Route calls through the batch endpoint, coalesced within `batch.window`. Ignored if `http.batch` isn't set. |

### ResponseMapping

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `dataPath` | `string` | `''` | Dotted path to the data in the body, e.g. `'data'` or `'data.users'`. Empty means the whole body. |
| `transform` | `(data: ResponseData) => DataValue` | none | Runs on the data at `dataPath`, before items are mapped. |
| `fields` | `Record<string, string \| FieldMapping>` | none | Target field to a dotted source path, or to `{ path, transform }`. Without it, items are copied as they are. |
| `keepUnmapped` | `boolean` | `false` | Copy every source field too, then apply `fields`. |
| `nested` | `Record<string, NestedMapping>` | none | Related objects to store under their own type. The key is the target field. |

### FieldMapping

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` | required | Dotted path into the source item. |
| `transform` | `(value: DataValue, item: DataRecord) => DataValue` | none | Converts the value. Gets the value and the whole source item. |

### NestedMapping

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `string` | required | Store type of the nested objects, e.g. `'Person'`. |
| `path` | `string` | the key | Dotted path to the nested object or array in the source item. |
| `mapping` | `ResponseMapping` | none | Mapping for each nested item. Only `fields`, `keepUnmapped` and `nested` apply. |
| `as` | `'ids' \| 'keep'` | `'ids'` | Replace the nested value with its id(s), or keep the mapped object(s) inline. |

### PaginationMapping

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `cursorPath` | `string` | none | Dotted path to the next cursor in the body, e.g. `'meta.nextCursor'`. Empty, `null` or missing means no next page. |
| `hasMorePath` | `string` | none | Dotted path to a boolean "has more" flag. Without it, "has more" is `nextCursor !== null`. |
| `totalCountPath` | `string` | none | Dotted path to the total item count. Numeric strings are accepted. |
| `cursorParam` | `string` | `'cursor'` | Query parameter that carries the cursor. |
| `limitParam` | `string` | `'limit'` | Query parameter that carries the page size. |
| `sortParam` | `string` | `'sort'` | Query parameter that carries the sort, as `field:dir,field:dir`. |

### FetchOptions

The third argument of `app.fetch()` and `http.fetchEndpoint()`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `cache` | `CacheMode` | `'network'` | Whether to use a stored copy. See [cache modes](#cache-modes). |
| `signal` | `AbortSignal` | none | Cancels the request. |
| `body` | `RequestBody` | none | Request body. For `batch: true` endpoints, a `FormData`, `URLSearchParams` or binary body skips the batch. |
| `headers` | `HeaderMap` | none | Extra headers, merged over the endpoint's. |
| `viewId` | `string` | none | Fill this ListView with the result ids (list endpoints only). The view has more pages only if the response gives a next cursor. |
| `append` | `boolean` | `false` | Append to the `viewId` view instead of replacing its ids. |

### FetchResult

```ts
interface FetchResult<T = DataValue> {
  data: T;
  ids: string[];
  page?: { nextCursor: string | null; hasMore: boolean; totalCount?: number };
  fromCache: boolean;
}
```

| Field | Description |
| --- | --- |
| `data` | The mapped data: one object, or an array for list endpoints. |
| `ids` | Ids written to the store under the endpoint's `type`. Empty without a `type`. |
| `page` | Pagination info. Only for list endpoints. |
| `fromCache` | `true` if the result came from the store without a request. |

### CacheMode

```ts
type CacheMode = 'network' | 'cache-first' | 'swr';
```

See [cache modes](#cache-modes).

### RetryConfig

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `maxAttempts` | `number` | `3` | Total attempts, including the first. |
| `baseDelay` | `number` | `500` | Delay before the first retry, in ms. Doubles each attempt. |
| `maxDelay` | `number` | `10000` | Longest delay, in ms. Also caps `Retry-After`. |
| `jitter` | `number` | `0.3` | Random extra delay, as a fraction (0 to 1) of the delay. |
| `retryOn` | `number[]` | `[408, 425, 429, 500, 502, 503, 504]` | Statuses worth retrying. Network errors and timeouts are always retryable. |
| `retryNonIdempotent` | `boolean` | `false` | Also retry POST and PATCH. Only if your API makes them idempotent. |

### Interceptors

```ts
interface Interceptors {
  request?: (ctx: RequestContext) => void | Promise<void>;
  response?: (response: Response, ctx: RequestContext) => Response | void | Promise<Response | void>;
  error?: (error: HttpError, ctx: RequestContext) => void;
}
```

| Hook | Description |
| --- | --- |
| `request` | Runs before every attempt. May change `ctx.url` and `ctx.init`. |
| `response` | Runs on every response, before the status check. May return a replacement `Response`. |
| `error` | Runs on every failed attempt, with the `HttpError`. Not for cancelled requests. |

### RequestContext

| Field | Type | Description |
| --- | --- | --- |
| `url` | `string` | Full URL with params filled in. Interceptors may change it. |
| `init` | `RequestInit & { headers: Record<string, string> }` | The `fetch` init: method, resolved headers (with `Authorization` when a token is attached), body, signal, credentials. Interceptors may change it. |
| `config` | `RequestConfig` | The original request config. |
| `attempt` | `number` | Retry counter, starting at `0`. |

### BatchConfig

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | required | Batch endpoint URL, relative to `baseUrl`. |
| `maxOperations` | `number` | `50` | Operations per request. Larger batches are split. |
| `window` | `number` | `10` | Coalesce `batch: true` endpoint calls made within this many ms. |
| `buildRequest` | `(operations: ResolvedBatchOperation[]) => RequestBody` | `{ operations }` | Builds the request body. |
| `parseResponse` | `(body: ResponseData) => BatchResult[]` | the array, or `body.results` | Reads per-operation results from the response body. |

### BatchOperation

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | `b1`, `b2`, … | Client id, for matching results. |
| `endpoint` | `string` | none | A registered endpoint name. Give this or `url`. |
| `url` | `string` | none | A raw URL. Ignored when `endpoint` is set. |
| `method` | `HttpMethod` | endpoint's, else `'GET'` | HTTP method. |
| `params` | `Params` | none | Path and query parameters. |
| `body` | `DataValue` | none | Body of this operation, sent inside the JSON batch request. |

### ResolvedBatchOperation

```ts
type ResolvedBatchOperation = {
  id: string;
  method: HttpMethod;
  url: string;   // params filled in, relative to baseUrl
  body?: DataValue;
};
```

What `buildRequest` receives, and what the default format sends.

### BatchResult

```ts
type BatchResult = {
  id?: string;
  status: number;
  body?: JsonValue;
};
```

One result from the batch endpoint. `status` is `0` when the server returned no result for an operation.

### RawBody, RequestBody and ResponseData

```ts
type RawBody = string | FormData | Blob | URLSearchParams | ArrayBuffer | ArrayBufferView;
type RequestBody = DataValue | RawBody | object;
type ResponseData = JsonValue | undefined;
```

`RawBody` is sent as it is. Any other `RequestBody` (a `JsonValue`, a `DataRecord` from the store or a form, or an object of your own type, including one declared with `interface`) is sent as JSON. `ResponseData` is what a request resolves to by default: parsed JSON, a string for text that isn't JSON, or `undefined` for an empty body. `JsonValue`, `JsonObject`, `DataValue` and `DataRecord` are exported from `arethesis` and `arethesis/core`.

### HttpMethod

```ts
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
```

### HeaderValue and HeaderMap

```ts
type HeaderValue = string | (() => string | undefined | null | Promise<string | undefined | null>);
type HeaderMap = Record<string, HeaderValue>;
```

A header is a string or a (possibly async) function called for each request. A `null` or `undefined` result leaves the header out.

### ParamValue and Params

```ts
type ParamValue = string | number | boolean | Date | null | undefined | Array<string | number | boolean>;
type Params = Record<string, ParamValue>;
```

Arrays repeat the key, dates become ISO strings, `null` and `undefined` are skipped.

### HttpError

```ts
class HttpError extends Error {
  constructor(message: string, status: number, details?: HttpErrorDetails);
  readonly name: 'HttpError';
  readonly status: number;
  readonly body: ResponseData;
  readonly url?: string;
  readonly method?: string;
  readonly kind: HttpErrorKind;
  readonly retryAfter?: number;
  readonly isClientError: boolean;
  readonly isServerError: boolean;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;
  readonly isUnauthorized: boolean;
  readonly displayMessage: string;
}
```

Exported from `arethesis` and `arethesis/core`.

| Member | Description |
| --- | --- |
| `message` | The status text, or `HTTP <status>`, `Network error`, `Request timed out`, `Invalid JSON in response`. |
| `status` | HTTP status. `0` for network errors, `408` for timeouts. |
| `body` | Parsed response body (raw text for `parse` errors), if any. |
| `url` | Request URL. |
| `method` | Request method. |
| `kind` | `'http'`, `'network'`, `'timeout'` or `'parse'`. |
| `retryAfter` | Seconds from a `Retry-After` header (a number of seconds, or the time left until an HTTP date). |
| `isClientError` | Status 400 to 499. |
| `isServerError` | Status 500 or higher. |
| `isNetworkError` | `kind === 'network'`. |
| `isTimeout` | `kind === 'timeout'`. |
| `isUnauthorized` | Status 401. |
| `displayMessage` | The body's `message`, `error`, `detail` or `title` string, else `message`. |

### HttpErrorKind

```ts
type HttpErrorKind = 'http' | 'network' | 'timeout' | 'parse';
```

See [Errors](#errors).

### HttpErrorDetails

The third argument of the `HttpError` constructor.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `body` | `ResponseData` | none | Response body. |
| `url` | `string` | none | Request URL. |
| `method` | `string` | none | Request method. |
| `kind` | `HttpErrorKind` | `'network'` if status is 0, else `'http'` | Failure kind. |
| `retryAfter` | `number` | none | Seconds from `Retry-After`. |

### AuthManager

```ts
class AuthManager extends Emitter<AuthEvents> {
  constructor(config: AuthConfig, options?: { fetch?: () => typeof fetch; resolveUrl?: (url: string) => string });
  readonly config: AuthConfig; // with defaults filled in
  getAccessToken(): string | null;
  getRefreshToken(): string | null;
  setTokens(accessToken: string, refreshToken?: string | null): void;
  clearTokens(): void;
  parseToken(token: string): TokenPayload | null;
  getUser<T extends TokenPayload = TokenPayload>(): T | null;
  secondsUntilExpiry(token: string): number;
  isTokenExpired(token: string): boolean;
  isTokenExpiringSoon(token: string): boolean;
  isAuthenticated(): boolean;
  ensureValidToken(): Promise<string | null>;
  refreshAccessToken(): Promise<boolean>;
  login<T = JsonValue>(credentials: object): Promise<T | null>;
  logout(): Promise<void>;
  destroy(): void;
}
```

Exported from `arethesis` and `arethesis/core`. `init({ auth })` creates one as `app.auth` (it's `null` without an `auth` config). The constructor's `fetch` option returns the `fetch` to use, and `resolveUrl` resolves the auth URLs; `init()` passes `http.fetch` and `http.resolveUrl`.

| Method | Description |
| --- | --- |
| `getAccessToken()` | The stored access token, or `null`. |
| `getRefreshToken()` | The stored refresh token, or `null`. |
| `setTokens(access, refresh?)` | Store tokens and emit `change`. Without a refresh token, the stored one is kept. Useful when tokens come from somewhere else, such as an OAuth redirect. |
| `clearTokens()` | Remove both tokens and emit `change`. Doesn't call the server. |
| `parseToken(token)` | Decode the token's claims with `config.parseToken`, or as a JWT. `null` for tokens that aren't JWTs. Memoized for the last token. |
| `getUser()` | Claims of the current access token, or `null`. |
| `secondsUntilExpiry(token)` | Seconds until `exp` (negative once expired). `Infinity` without `exp`. |
| `isTokenExpired(token)` | `exp` has passed. |
| `isTokenExpiringSoon(token)` | `exp` is within `refreshThreshold` seconds. |
| `isAuthenticated()` | An access token is stored and not expired. Opaque tokens count as valid. |
| `ensureValidToken()` | The access token, refreshed first if it expires soon. `null` if there's none or the session ended. |
| `refreshAccessToken()` | Refresh now. Resolves `true` on success. Concurrent calls share one request. |
| `login(credentials)` | Post to `loginUrl`, store the tokens, emit `login`. Resolves with the response body, or `null` on failure. Never throws. |
| `logout()` | Post to `logoutUrl` (if set), clear the tokens and emit `logout`. Doesn't clear the store; use `app.logout()` for that. |
| `destroy()` | Remove the cross-tab listener and all event listeners. |

It also has the `Emitter` methods: `on(event, listener)` (returns an unsubscribe function), `once`, `off`, `emit` and `clear`.

```ts
const user = app.auth?.getUser<{ sub: string; name: string; roles: string[] }>();
if (user?.roles.includes('admin')) showAdminMenu();

app.auth?.on('expired', () => toast.warning('Your session has ended. Please sign in again.'));
```

### AuthEvents

| Event | Payload | When |
| --- | --- | --- |
| `change` | `{ authenticated: boolean }` | Tokens were set or cleared, in this tab or (with `'local'` storage) another one. |
| `login` | none | `login()` succeeded. |
| `logout` | none | `logout()` finished. |
| `refresh` | none | The access token was refreshed. |
| `expired` | none | The refresh token was rejected, or a refresh was needed and there was no refresh token. The tokens are already cleared. |

### AuthConfig

The `auth` option of `init()`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `loginUrl` | `string` | required | `login()` posts the credentials here as JSON. |
| `refreshUrl` | `string` | required | The refresh request posts `{ [refreshBodyField]: refreshToken }` here. |
| `logoutUrl` | `string` | none | `logout()` posts here so the server can revoke the refresh token. |
| `storage` | `TokenStorage` | `'local'` | Where tokens live. |
| `accessTokenKey` | `string` | `'access_token'` | Storage key for the access token. |
| `refreshTokenKey` | `string` | `'refresh_token'` | Storage key for the refresh token. |
| `refreshThreshold` | `number` | `60` | Refresh when the token expires within this many seconds. |
| `onSessionExpired` | `() => void` | none | Called when the session ends: the refresh token was rejected, or a refresh was needed and there was none. |
| `parseToken` | `(token: string) => TokenPayload \| null` | JWT decode | Reads claims (at least `exp`) from a token, for opaque tokens. |
| `tokenPaths` | `{ accessToken?: string; refreshToken?: string }` | `{ accessToken: 'access_token', refreshToken: 'refresh_token' }` | Dotted paths to the tokens in login and refresh responses. |
| `refreshBodyField` | `string` | `'refresh_token'` | Field name for the refresh token in the refresh and logout bodies. |
| `credentials` | `RequestCredentials` | browser default | `fetch` credentials mode for login, refresh and logout. |

### TokenStorage

```ts
type TokenStorage = 'local' | 'session' | 'memory' | Storage;
```

See [Storage](#storage).

### TokenPayload

```ts
interface TokenPayload {
  exp?: number;  // expiry, seconds since the epoch
  iat?: number;  // issued at, seconds since the epoch
  sub?: string;  // subject, usually the user id
  [claim: string]: JsonValue | undefined;
}
```

Decoded token claims, as returned by `getUser()` and `parseToken()`.
