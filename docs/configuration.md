# Configuration and the app object

Every Arethesis page has one app object. It owns the store, the list views, the HTTP client, validation, binding, plugins and, once you configure them, authentication, persistence and real-time connections. You get it with `getArethesis()` and start it with `init()`.

This page covers the app object, every `init()` option, and the app's lifecycle. Each area has its own page for the details: [Data](data.md), [HTTP and authentication](http.md), [Real-time](realtime.md), [Collaboration](collaboration.md), [Mixins](mixins.md) and [Plugins](plugins.md).

## Start the app

```ts
import { getArethesis } from 'arethesis';

const app = getArethesis();
await app.init({
  http: { baseUrl: '/api' },
});
```

`getArethesis()` returns the shared instance, so any module can call it and get the same app. `init()` is idempotent: the first call starts the app and later calls return the same promise, whatever config you pass them.

You can use the store, register types and endpoints, and add plugins before `init()`. Wait for `init()` before fetching, so requests use your `http` settings and auth, and before relying on real-time services, which `init()` creates.

## Describe your data

Register types and endpoints either as functions or as `init()` options. Both do the same thing.

```ts
import { defineType, defineEndpoint, getArethesis } from 'arethesis';

defineType({ name: 'Person', endpoint: 'getPerson', ttl: 5 * 60_000 });
defineEndpoint('getPerson', { url: '/people/:id', type: 'Person' });
defineEndpoint('listPeople', { url: '/people', type: 'Person', list: true });

await getArethesis().init({ http: { baseUrl: '/api' } });
```

```ts
await getArethesis().init({
  http: { baseUrl: '/api' },
  types: [{ name: 'Person', endpoint: 'getPerson', ttl: 5 * 60_000 }],
  endpoints: {
    getPerson: { url: '/people/:id', type: 'Person' },
    listPeople: { url: '/people', type: 'Person', list: true },
  },
});
```

The functions are handy when each feature module registers its own types. The options are handy when one file configures everything. See [Data](data.md) for type options and [HTTP](http.md) for endpoint options.

## A full setup

```ts
import { getArethesis } from 'arethesis';

const app = getArethesis();

await app.init({
  http: {
    baseUrl: 'https://api.example.com',
    headers: { 'X-Client': 'web' },
    timeout: 15_000,
  },
  auth: {
    loginUrl: '/auth/login',
    refreshUrl: '/auth/refresh',
    logoutUrl: '/auth/logout',
    onSessionExpired: () => location.assign('/login'),
  },
  persistence: { dbName: 'my-app', maxAge: 24 * 3600_000 },
  sse: { url: '/events' },
  websocket: { url: '/ws' },
  validation: { messages: { required: 'Pflichtfeld' } },
  plugins: ['date-utils', { plugin: 'async-validators', options: {} }],
  types: [{ name: 'Person', endpoint: 'getPerson' }],
  endpoints: {
    getPerson: { url: '/people/:id', type: 'Person' },
  },
});
```

Relative `sse.url`, `websocket.url` and `azurePubSub.negotiateUrl` values resolve against `http.baseUrl`, so `/events` above becomes `https://api.example.com/events` and `/ws` becomes `wss://api.example.com/ws`.

## What `init()` does

`init()` runs these steps in order:

1. Registers the plugins in `config.plugins`.
2. Runs each plugin's `beforeInit` hook. A hook may return a changed config.
3. Configures the HTTP client, and uses `http.fetch` for template loading too.
4. Registers `types`, `endpoints` and `validation.messages`.
5. Creates `app.auth` if `auth` is set.
6. Opens IndexedDB (unless `persistence: false`) and loads every saved object into the store.
7. Creates `app.sse`, `app.ws` and `app.azurePubSub` for the options you set. When auth is configured, each one gets the access token for URLs on trusted origins.
8. Applies `data-mixin` declarations in the document (unless `mixins: false`).
9. Runs each plugin's `afterInit` hook.
10. Sets `isInitialized`, connects real-time services (unless `autoConnect: false`) and emits `ready`.

Step 6 can take up to `persistence.openTimeout` (5 seconds by default) if the browser never answers the IndexedDB open request. If that matters, lower the timeout or turn persistence off.

## Lean imports

`arethesis` installs the defaults: the real-time managers, `app.collab`, the built-in mixins and the built-in plugins. `arethesis/core` installs none of them. With the lean core:

- `sse`, `websocket` and `azurePubSub` need `import 'arethesis/realtime'`. Without it, `init()` throws and names the import.
- `app.collab` needs `import 'arethesis/collab'`. Without it, reading `app.collab` throws.
- `data-mixin` needs `registerBuiltInMixins()` from `arethesis/mixins`, or your own mixins.
- Plugins by name (`'date-utils'`) need the plugin registered. Import its factory from `arethesis/plugins/<name>` and pass the plugin it returns instead.

```ts
import { getArethesis } from 'arethesis/core';
import 'arethesis/realtime';
import { dateUtilsPlugin } from 'arethesis/plugins/date-utils';

await getArethesis().use(dateUtilsPlugin()).init({ sse: { url: '/api/events' } });
```

## Fetch and list data

The app has shortcuts for the most common data calls.

```ts
// Call a named endpoint. The result is stored and the mapped data returned.
const person = await app.fetch<Person>('getPerson', { id: 42 });

// Serve from the store if fresh, otherwise fetch.
await app.fetch('getPerson', { id: 42 }, { cache: 'cache-first' });

// A raw request with retries, auth and interceptors. Nothing is stored.
const stats = await app.request<Stats>({ url: '/stats', params: { range: '7d' } });

// A list view: shared, paginated, and kept in sync with the store.
const view = app.list({ type: 'Person', endpoint: 'listPeople', pageSize: 25 });
await app.listViews.load(view);
```

See [HTTP](http.md) for endpoints, mapping and cache modes, and [Data](data.md) for list views.

## Sessions

With `auth` configured, `login()` posts the credentials to `auth.loginUrl`, stores the tokens, and reconnects real-time services so they use the new token.

```ts
const user = await app.login<User>({ email, password });
if (!user) showError('Wrong email or password');
```

`login()` resolves to the parsed response body, or `null` if the server rejected the credentials. It throws if `auth` isn't configured.

`logout()` disconnects real-time services, tells the server (if `auth.logoutUrl` is set), clears the tokens, and wipes every cached object from memory and IndexedDB, so the next person on the device sees nothing.

```ts
app.on('logout', () => location.assign('/login'));
await app.logout();
```

Mounted components stay subscribed through a logout: they receive a `delete` event for each cleared object, and keep working when the next user signs in.

## Events

The app is an event emitter. `on()` returns an unsubscribe function.

```ts
const off = app.on('ready', () => document.body.classList.add('app-ready'));
app.once('logout', () => console.log('signed out'));
off();
```

| Event | Payload | When |
| --- | --- | --- |
| `ready` | none | `init()` finished |
| `logout` | none | `logout()` finished clearing the session and the cache |

Other parts of the app have their own events: `app.auth` (see [HTTP](http.md)), `app.optimistic` (see [Data](data.md)), and the real-time managers (see [Real-time](realtime.md)).

## Teardown

`destroy()` takes the app apart: it disconnects real-time services, stops watching the DOM for mixins, runs each plugin's `destroy` hook, stops the auth manager listening for token changes in other tabs, closes IndexedDB and removes the app's event listeners. `auth`, `persistence`, `sse`, `ws` and `azurePubSub` go back to `null` and `isInitialized` to `false`, so you can call `init()` on the same instance again. If it was the shared instance, the next `getArethesis()` call creates a new one.

Pages rarely need this. Tests do:

```ts
import { Arethesis, getArethesis } from 'arethesis';

afterEach(() => Arethesis.resetInstance());

test('loads a person', async () => {
  const app = getArethesis();
  await app.init({ persistence: false, mixins: false, http: { fetch: mockFetch } });
  // ...
});
```

`destroy()` does not clear the store or IndexedDB: the store keeps its objects in memory, and IndexedDB keeps what was saved. Use `logout()` to wipe them.

## API reference

### getArethesis

```ts
function getArethesis(): Arethesis
```

Returns the shared `Arethesis` instance, creating it on first use. Same as `Arethesis.getInstance()`. Exported from `arethesis` and `arethesis/core`.

### defineType

```ts
function defineType(config: TypeConfig): TypeConfig
```

Registers a type on the shared instance's store and returns the config. Same as `getArethesis().defineType(config)`. Registering a name again replaces its config. See [TypeConfig](data.md) for the options. Exported from `arethesis` and `arethesis/core`.

### defineEndpoint

```ts
function defineEndpoint(name: string, config: EndpointConfig): EndpointConfig
```

Registers a named endpoint on the shared instance's HTTP client and returns the config. Same as `getArethesis().defineEndpoint(name, config)`. See [HTTP](http.md) for `EndpointConfig`. Exported from `arethesis` and `arethesis/core`.

### VERSION

```ts
const VERSION: string
```

The framework version, such as `'0.4.0'`. Also available as `app.version`. Exported from `arethesis` and `arethesis/core`.

### Arethesis

```ts
class Arethesis extends Emitter<ArethesisEvents> {
  constructor();
  static getInstance(): Arethesis;
  static resetInstance(): void;
}
```

The application object. Exported from `arethesis` and `arethesis/core`. Use the shared instance from `getArethesis()`. You can construct your own with `new Arethesis()`, but components, bindings and the kit always use the store, list views, HTTP client and binder of the most recently constructed instance, so one app per page is the supported setup.

| Static method | Description |
| --- | --- |
| `getInstance()` | The shared instance, created on first call |
| `resetInstance()` | Calls `destroy()` on the shared instance and forgets it. Mainly for tests |

#### Properties

| Property | Type | Description |
| --- | --- | --- |
| `version` | `string` | The framework version, same as `VERSION` |
| `store` | `ObjectStore` | The normalized object cache. See [Data](data.md) |
| `listViews` | `ListViewRegistry` | Paginated list views. See [Data](data.md) |
| `optimistic` | `OptimisticUpdateManager` | Optimistic create, update and delete with rollback. See [Data](data.md) |
| `http` | `HttpClient` | HTTP client and endpoint registry. See [HTTP](http.md) |
| `validation` | `ValidationEngine` | Validators and their messages. See [Binding and validation](binding.md) |
| `binder` | `DataBinder` | DOM binding. See [Binding and validation](binding.md) |
| `plugins` | `PluginManager` | Registered plugins. See [Plugins](plugins.md) |
| `mixins` | `MixinRegistry` | The mixin registry (shared by every instance). See [Mixins](mixins.md) |
| `auth` | `AuthManager \| null` | Set by `init()` when `auth` is configured. See [HTTP](http.md) |
| `persistence` | `PersistenceManager \| null` | Set by `init()` unless persistence is off or IndexedDB is unavailable. See [Data](data.md) |
| `sse` | `SSEManager \| null` | Set by `init()` when `sse` is configured. See [Real-time](realtime.md) |
| `ws` | `WebSocketManager \| null` | Set by `init()` when `websocket` is configured. See [Real-time](realtime.md) |
| `azurePubSub` | `AzurePubSubManager \| null` | Set by `init()` when `azurePubSub` is configured. See [Real-time](realtime.md) |
| `config` | `ArethesisConfig` | Read-only. The config `init()` used, after plugins' `beforeInit` hooks. `{}` before `init()` |
| `isInitialized` | `boolean` | Read-only. `true` once `init()` has finished |
| `collab` | `CollabManager` | Read-only. Collaborative editing over `app.ws`. Created on first access; throws if collaboration isn't loaded. See [Collaboration](collaboration.md) |

#### init

```ts
init(config?: ArethesisConfig): Promise<void>
```

Configures and starts the app. See "What `init()` does" above for the steps and `ArethesisConfig` below for the options. Calling it again returns the first call's promise and ignores the new config. After `destroy()`, `init()` starts the app again.

#### use

```ts
use<O = PluginOptions>(plugin: PluginRef<O> | PluginRef, options?: O, registration?: PluginRegistrationOptions): this
```

Registers a plugin and returns the app, so calls chain. `plugin` is a plugin object, the name of a built-in plugin, or `{ plugin, options }`. Plugins added after `init()` run their `afterInit` hook right away. See [Plugins](plugins.md).

| Param | Type | Description |
| --- | --- | --- |
| `plugin` | `PluginRef` | The plugin to register |
| `options` | `O` | Passed to the plugin's `install` hook. Typed by the plugin's options type when you pass a plugin object (`PluginOptions` is `object \| undefined`) |
| `registration` | `PluginRegistrationOptions` | `{ override: true }` replaces a plugin with the same name |

```ts
app.use(dateUtilsPlugin()).use(myPlugin, { verbose: true });
```

#### defineType

```ts
defineType(config: TypeConfig): TypeConfig
```

Registers a type on `app.store`. Returns the config.

#### defineEndpoint

```ts
defineEndpoint(name: string, config: EndpointConfig): EndpointConfig
```

Registers a named endpoint on `app.http`. Returns the config.

#### fetch

```ts
fetch<T = JsonValue>(endpoint: string | EndpointConfig, params?: Params, options?: FetchOptions): Promise<T>
```

Calls an endpoint, writes the result to the store, and resolves to the mapped data: one item, or an array for list endpoints. `endpoint` is a registered name or an inline config. Use `app.http.fetchEndpoint()` if you also need the stored ids and pagination. `T` defaults to `JsonValue`; name your own shape with `app.fetch<Person>('getPerson', { id: 42 })`.

| Param | Type | Description |
| --- | --- | --- |
| `endpoint` | `string \| EndpointConfig` | Endpoint name or config |
| `params` | `Params` | Path (`:id`) and query parameters |
| `options` | `FetchOptions` | `cache` (`'network'`, `'cache-first'` or `'swr'`), `signal`, `body`, `headers`, `viewId`, `append`. See [HTTP](http.md) |

#### request

```ts
request<T = JsonValue>(config: RequestConfig): Promise<T>
```

Makes a raw request with retries, auth and interceptors, and resolves to the parsed body. Nothing is written to the store. `T` defaults to `JsonValue`. See [HTTP](http.md) for `RequestConfig`.

```ts
await app.request({ url: '/tasks/:id', method: 'PATCH', params: { id: 7 }, body: { done: true } });
```

#### list

```ts
list(config: ListViewConfig): ListView
```

Gets or creates a list view. Same as `app.listViews.getOrCreate(config)`. It doesn't load anything: call `app.listViews.load(view)` or bind the view to a component. See [Data](data.md).

#### connect

```ts
connect(): void
```

Connects every configured real-time service. `init()` calls it unless `autoConnect` is `false`.

#### disconnect

```ts
disconnect(): void
```

Disconnects SSE, WebSocket and Azure Web PubSub. Call `connect()` to reconnect.

#### login

```ts
login<T = JsonValue>(credentials: object): Promise<T | null>
```

Posts `credentials` as JSON to `auth.loginUrl` and stores the returned tokens. Resolves to the parsed response body, or `null` if the server rejected the login or sent no token. On success, after `init()`, it reconnects real-time services (unless `autoConnect` is `false`). Throws if `auth` isn't configured. `credentials` must be JSON (`JsonObject`); `T` defaults to `JsonValue`.

#### logout

```ts
logout(): Promise<void>
```

Disconnects real-time services, logs out of the auth manager (which calls `auth.logoutUrl` if set and clears the tokens), clears the store, resets every list view, clears IndexedDB and emits `logout`.

#### destroy

```ts
destroy(): void
```

Closes collaboration sessions opened with `app.collab.open()`, disconnects real-time services, stops the mixin observer, runs plugins' `destroy` hooks, destroys the auth manager, closes IndexedDB and removes all event listeners. Then it sets `auth`, `persistence`, `sse`, `ws` and `azurePubSub` to `null`, detaches the store from IndexedDB and resets `isInitialized`, so `init()` can run again. If this is the shared instance, `getArethesis()` creates a new one next time. The store's contents are left as they are.

#### on, once, off

```ts
on<K extends keyof ArethesisEvents>(event: K, listener: (payload: ArethesisEvents[K]) => void): () => void
once<K extends keyof ArethesisEvents>(event: K, listener: (payload: ArethesisEvents[K]) => void): () => void
off<K extends keyof ArethesisEvents>(event: K, listener: (payload: ArethesisEvents[K]) => void): void
```

Inherited from `Emitter`. `on()` and `once()` return an unsubscribe function. A listener that throws is logged and doesn't stop the others.

### ArethesisEvents

```ts
interface ArethesisEvents {
  ready: void;
  logout: void;
}
```

| Event | Payload | Description |
| --- | --- | --- |
| `ready` | `void` | `init()` finished: plugins ran, services exist and, by default, are connecting |
| `logout` | `void` | `logout()` finished clearing tokens, the store, list views and IndexedDB |

Type exported from `arethesis` and `arethesis/core`.

### ArethesisConfig

```ts
interface ArethesisConfig {
  http?: HttpConfig;
  auth?: AuthConfig;
  persistence?: boolean | PersistenceOptions;
  sse?: SSEConfig;
  websocket?: WebSocketConfig;
  azurePubSub?: AzurePubSubConfig;
  validation?: { messages?: Record<string, string> };
  plugins?: PluginRef[];
  types?: TypeConfig[];
  endpoints?: Record<string, EndpointConfig>;
  autoConnect?: boolean;
  mixins?: boolean | { root?: Element | Document; observe?: boolean };
}
```

The options for `init()`. Every field is optional. Type exported from `arethesis` and `arethesis/core`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `http` | `HttpConfig` | `{}` | HTTP client settings. See the `http` table below |
| `auth` | `AuthConfig` | none | JWT authentication with automatic refresh. See the `auth` table below |
| `persistence` | `boolean \| PersistenceOptions` | `true` | IndexedDB persistence. `false` turns it off; an object configures it. See the `persistence` table below |
| `sse` | `SSEConfig` | none | Server-Sent Events for cache invalidation. See [Real-time](realtime.md) |
| `websocket` | `WebSocketConfig` | none | WebSocket for channels, presence and collaboration. See [Real-time](realtime.md) |
| `azurePubSub` | `AzurePubSubConfig` | none | Azure Web PubSub. See [Real-time](realtime.md) |
| `validation.messages` | `Record<string, string>` | none | Replace built-in validator messages by name, e.g. for translation. `{param}` placeholders such as `{min}` are filled in. Names that aren't registered when `init()` runs are ignored |
| `plugins` | `PluginRef[]` | `[]` | Plugins to register before anything else, same as calling `use()` |
| `types` | `TypeConfig[]` | `[]` | Types to register, same as calling `defineType()` |
| `endpoints` | `Record<string, EndpointConfig>` | `{}` | Endpoints to register by name, same as calling `defineEndpoint()` |
| `autoConnect` | `boolean` | `true` | Connect real-time services at the end of `init()` and after `login()`. With `false`, call `app.connect()` yourself |
| `mixins` | `boolean \| object` | `true` | Apply `data-mixin` declarations in the document. `false` skips it. See the `mixins` table below |

#### http

The HTTP client's settings. The common fields are below; see [HTTP](http.md) for retries, interceptors and batching.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `baseUrl` | `string` | `''` | Prefix for relative URLs, such as `'/api'` or `'https://api.example.com'`. Also used for `sse.url` and `azurePubSub.negotiateUrl` |
| `headers` | `HeaderMap` | none | Headers for every request. Function values are called per request |
| `retry` | `RetryConfig \| false` | see [HTTP](http.md) | Retry policy for idempotent requests, or `false` |
| `timeout` | `number` | `30000` | Request timeout in milliseconds |
| `fetch` | `typeof fetch` | `globalThis.fetch` | `fetch` implementation for requests, auth, template loading and Azure negotiation. Useful for tests and mock backends |
| `credentials` | `RequestCredentials` | none | Passed to `fetch` |
| `interceptors` | `Interceptors` | none | Request, response and error hooks |
| `batch` | `BatchConfig` | none | Batch endpoint settings |
| `trustedOrigins` | `string[]` | `[]` | Extra origins allowed to receive the bearer token. The `baseUrl` origin and the page origin are always trusted |

#### auth

Turns on `app.auth` and `app.login()`. See [HTTP](http.md) for the full flow.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `loginUrl` | `string` | required | Where `login()` posts credentials |
| `refreshUrl` | `string` | required | Where the refresh token is exchanged for a new access token |
| `logoutUrl` | `string` | none | Called by `logout()` |
| `storage` | `'local' \| 'session' \| 'memory' \| Storage` | `'local'` | Where tokens are kept |
| `accessTokenKey` | `string` | `'access_token'` | Storage key for the access token |
| `refreshTokenKey` | `string` | `'refresh_token'` | Storage key for the refresh token |
| `refreshThreshold` | `number` | `60` | Refresh when the token expires within this many seconds |
| `onSessionExpired` | `() => void` | none | Called when the session can't be refreshed |
| `parseToken` | `(token: string) => TokenPayload \| null` | JWT decode | Custom token parser, e.g. for opaque tokens |
| `tokenPaths` | `{ accessToken?: string; refreshToken?: string }` | none | Paths to the tokens in login and refresh responses |
| `refreshBodyField` | `string` | `'refresh_token'` | Field name for the refresh token in the refresh request body |
| `credentials` | `RequestCredentials` | none | Passed to `fetch` for auth requests |

#### persistence

`true` (the default) uses IndexedDB with the defaults below. `false` turns it off. An object sets options:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `dbName` | `string` | `'arethesis'` | IndexedDB database name |
| `maxAge` | `number` | none | Drop saved objects older than this many milliseconds when loading |
| `flushDelay` | `number` | `50` | Milliseconds to wait before writing a batch |
| `openTimeout` | `number` | `5000` | Give up opening the database after this many milliseconds and turn persistence off |

See [Data](data.md) for how persistence works.

#### sse, websocket, azurePubSub

Each one creates a real-time manager during `init()`. They need the real-time managers loaded (`arethesis`, or `arethesis/core` plus `import 'arethesis/realtime'`).

| Option | Required fields | Creates | Notes |
| --- | --- | --- | --- |
| `sse` | `url` | `app.sse` | Relative `url` resolves against `http.baseUrl`. Invalidation messages update the store and list views |
| `websocket` | `url` | `app.ws` | Used by channels, presence and `app.collab`. A relative `url` resolves against `http.baseUrl`, or the page if there's none, with `http`/`https` switched to `ws`/`wss`. A `ws://` or `wss://` URL is used as is |
| `azurePubSub` | `negotiateUrl` | `app.azurePubSub` | Relative `negotiateUrl` resolves against `http.baseUrl`. Uses `http.fetch` unless you set `azurePubSub.fetch` |

With `auth` configured, each manager sends the current access token, but only when its URL is on a trusted origin. See [Real-time](realtime.md) for every option.

#### mixins

| Value | Effect |
| --- | --- |
| `true` (default) | Apply `data-mixin` in `document` now and to elements added later |
| `false` | Do nothing. Apply mixins yourself through `app.mixins` |
| `{ root, observe }` | Choose the root and whether to keep watching |

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `root` | `Element \| Document` | `document` | Where to look for `data-mixin` elements |
| `observe` | `boolean` | `true` | Keep applying mixins to elements added later. `false` applies them once |

Outside a browser (no `document`), this step is skipped. See [Mixins](mixins.md).
