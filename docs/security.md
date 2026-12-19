# Security

Arethesis tries to make the safe thing the default. Here's what it does for you, what is still up to you, and which helpers to reach for in your own code.

## What the framework does

### Untrusted text and HTML

- **Text is text.** Bindings write with `textContent` and create badges, tags, links and images with DOM APIs, never by building markup strings.
- **URLs are sanitized.** Values bound to `href`, `src`, `srcset`, `action`, `formaction`, `poster`, `background`, `ping` and `xlink:href` go through [`sanitizeUrl`](utilities.md#sanitizeurl): `javascript:`, `vbscript:`, `data:text/html` and obfuscated variants (with spaces or control characters in the scheme) are dropped. Links allow `http(s)`, `mailto:`, `tel:` and relative URLs. Images allow `http(s)`, `blob:` and raster `data:image/*`, but not SVG data URLs.
- **HTML is sanitized.** The `html` display type, the rich-text editor and the markdown renderer use an allowlist sanitizer, [`sanitizeHtml`](utilities.md#sanitizing-html-and-urls). It parses into an inert document, so nothing runs or loads while it works. Scripts, styles, iframes, SVG, MathML, forms and form controls are removed with their content, as are comments and every `on…` attribute. Unknown tags are unwrapped and unknown attributes removed. `target="_blank"` links get `rel="noopener noreferrer"`. For posts and comments, the [`'ugc'` preset](utilities.md#posts-and-comments) is stricter about images and links. Opt out with `trusted: true` only for content you control completely.
- **Event-handler attributes can't be bound.** `attribute: 'onclick'` (any `on*`) is ignored. So is a bound `style` attribute whose value contains `url(` or `expression`.
- **Templates in code escape by default.** The [`html`](text-and-input.md#html-escaping-templates) template tag escapes every value, checks URLs in URL attributes, and throws where escaping can't help: unquoted attributes, values between attributes, `on…` handlers, and inside `<script>` or `<style>`. `setHtml` only accepts its output, so a raw string can't reach `innerHTML` by accident.
- **Rich text stays clean.** The [rich-text editor](plugins.md#rich-text) sanitizes its initial content, every paste and its output, and checks link URLs before applying them.

### Tokens and requests

- **Tokens stay home.** The bearer token is only attached to requests for the page origin, the `baseUrl` origin, or `trustedOrigins`. Origins must match exactly: scheme, host and port. SSE and WebSocket URLs only get `?token=` when they point at a trusted origin. See [HTTP](http.md).
- **Safe retries.** POST and PATCH are never retried unless you opt in with `retryNonIdempotent`, so a slow response can't create duplicates.
- **Peer messages can't edit your cache.** With Azure Web PubSub cache invalidation, only messages sent by the server are applied. See [Real-time](realtime.md).

### Data and storage

- **No prototype pollution.** Merges, response mapping and the [path helpers](utilities.md#object-paths) skip `__proto__`, `constructor` and `prototype`. `getPath` also only reads own properties, so a path can't reach inherited ones.
- **Cache isolation on logout.** `app.logout()` disconnects real-time connections, clears tokens, the in-memory store, list views and IndexedDB, so the next person on a shared device sees nothing.
- **Saved settings are checked on read.** [`definePrefs`](text-and-input.md#saved-settings-defineprefs) ignores stored values of the wrong type or that fail `validate`, so a tampered or stale entry falls back to the defaults instead of breaking the page.

## What's up to you

- **Token storage.** Tokens default to `localStorage`, which any script on your origin can read. Use `storage: 'session'` or `'memory'` to limit exposure, use HTTP-only cookies (`credentials: 'include'`) if your backend supports them, and deploy a strict Content Security Policy.
- **Tokens in URLs.** `EventSource` can't send headers, so SSE (and, by default, WebSocket) connections carry the token as a query parameter. Make sure your servers and proxies don't log it, or disable it with `tokenParam: false` and authenticate with cookies instead.
- **Your own templates.** Template files and inline component `html` are trusted markup. Don't build them from user input.
- **`innerHTML` in your code.** Hooks like `onBind` are plain DOM code. Use `textContent` (or the binder) for user data, the `html` tag for markup with values in it, and `sanitizeHtml` for HTML from users.
- **`unsafeHtml` and `trusted: true`** turn the protection off. Use them only for content you produce yourself.
- **Safe URLs can still go anywhere.** `sanitizeUrl` stops script URLs, not links to other sites: `https://` and protocol-relative `//host/` URLs pass. If a link must stay on your site, check its origin yourself.
- **Allowed attributes are still yours to judge.** The sanitizer keeps `class` by default, so user HTML can use your CSS classes. Pass a narrower `allowedAttributes` if that matters for your page. A `data-*` wildcard leaves out the attributes Arethesis acts on, but not those your own scripts do. URLs in `data-` attributes aren't checked: pass them through `sanitizeUrl` before you use them.
- **Validation is UX, not security.** Always validate on the server too. Async validators fail open by default, so a check that can't complete lets the value through.

## Helpers for your own code

| Task | Use |
| --- | --- |
| Put text in the page | `element.textContent = value` |
| Build markup with values in it | [`html`](text-and-input.md#html) and [`setHtml`](text-and-input.md#sethtml) |
| Escape a string by hand | [`escapeHtml`](text-and-input.md#escapehtml) |
| Show HTML from users | [`sanitizeHtml`](utilities.md#sanitizehtml) |
| Check a URL before using it | [`sanitizeUrl`](utilities.md#sanitizeurl) |
| Get plain text out of HTML | [`htmlToText`](utilities.md#htmltotext) |
| Read or write a path from server data | [`getPath`](utilities.md#getpath) and [`setPath`](utilities.md#setpath) |
| Merge server data into an object | [`deepMerge`](utilities.md#deepmerge) |

## Reporting a vulnerability

Please report vulnerabilities privately with GitHub's "Report a vulnerability" button on the repository's [Security tab](https://github.com/aideendewinter/arethesis/security), not in a public issue. See the [security policy](https://github.com/aideendewinter/arethesis/blob/main/SECURITY.md) for details.
