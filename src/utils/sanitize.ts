/**
 * Allowlist HTML sanitizer.
 *
 * Parses into an inert document (scripts don't run, images don't load), keeps
 * only allowed tags and attributes, and cleans every URL. Used by the `html`
 * display type and the rich-text editor.
 *
 * @module utils/sanitize
 */

import { sanitizeUrl } from './url';

/**
 * Which URLs a {@link SanitizeOptions.urlPolicy} lets through: a function
 * that gets the resolved URL, or a list of origins (`'https://cdn.example'`)
 * and schemes (`'https:'`).
 */
export type UrlPolicy = ((url: URL) => boolean) | readonly string[];

/** A starting point for {@link sanitizeHtml}: see {@link SanitizeOptions.preset}. */
export type SanitizePreset = 'default' | 'ugc';

/**
 * Options for {@link sanitizeHtml}. Without a `preset`, each list replaces its
 * default; with one, it adds to the preset's.
 */
export interface SanitizeOptions {
  /**
   * Start from a named policy, and add `allowedTags` and `allowedAttributes`
   * to it. `'default'` is what you get with no options. `'ugc'`, for posts and
   * comments, also keeps `<details>` and `<summary>`, removes images, and sets
   * `rel="nofollow ugc noopener"` on every link. A tag named in
   * `allowedAttributes` is allowed too, so `{ img: ['src', 'alt'] }` brings images back.
   */
  preset?: SanitizePreset;
  /** Allowed tag names (lowercase). Other tags are unwrapped: their content stays. @default {@link DEFAULT_TAGS} */
  allowedTags?: Iterable<string>;
  /**
   * Allowed attributes per tag; `'*'` applies to every tag. A name ending in
   * `-*` allows a family (`'data-*'`, `'aria-*'`), except the `data-` attributes
   * the framework acts on, such as `data-mixin` and `data-bind`: those have to
   * be named in full. `on…` attributes are always removed. @default {@link DEFAULT_ATTRIBUTES}
   */
  allowedAttributes?: Readonly<Record<string, readonly string[]>>;
  /** The `rel` every link gets, replacing its own. `target="_blank"` links also get `noopener noreferrer`. @default none, or `'nofollow ugc noopener'` with the `'ugc'` preset */
  linkRel?: string;
  /**
   * Limits on where URLs point, on top of {@link sanitizeUrl}: `link` for
   * `href` and `cite`, `image` for `src`, `poster` and `background`. URLs that
   * don't pass are removed. With an `image` policy, `srcset` is always removed.
   */
  urlPolicy?: { link?: UrlPolicy; image?: UrlPolicy };
}

/** The tags {@link sanitizeHtml} keeps by default. Frozen: spread it to extend it. */
export const DEFAULT_TAGS: readonly string[] = /* @__PURE__ */ Object.freeze([
  'a', 'abbr', 'b', 'blockquote', 'br', 'code', 'del', 'div', 'em', 'figcaption', 'figure',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark', 'ol', 'p',
  'pre', 's', 'small', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'tr', 'u', 'ul',
]);

/** The attributes {@link sanitizeHtml} keeps by default, per tag (`'*'` is every tag). Frozen: spread it to extend it. */
export const DEFAULT_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = /* @__PURE__ */ Object.freeze({
  '*': /* @__PURE__ */ Object.freeze(['class', 'title', 'lang', 'dir']),
  a: /* @__PURE__ */ Object.freeze(['href', 'target', 'rel']),
  img: /* @__PURE__ */ Object.freeze(['src', 'alt', 'width', 'height']),
  td: /* @__PURE__ */ Object.freeze(['colspan', 'rowspan']),
  th: /* @__PURE__ */ Object.freeze(['colspan', 'rowspan', 'scope']),
  ol: /* @__PURE__ */ Object.freeze(['start']),
});

/** What's kept, worked out from the options. */
interface Policy {
  tags: Set<string>;
  attrs: Readonly<Record<string, readonly string[]>>;
  linkRel: string;
  urls: NonNullable<SanitizeOptions['urlPolicy']>;
}

function resolvePolicy(options: SanitizeOptions): Policy {
  const { preset, allowedTags, allowedAttributes, urlPolicy: urls = {} } = options;
  const ugc = preset === 'ugc';
  const linkRel = options.linkRel ?? (ugc ? 'nofollow ugc noopener' : '');
  if (!preset) return { tags: new Set(allowedTags ?? DEFAULT_TAGS), attrs: allowedAttributes ?? DEFAULT_ATTRIBUTES, linkRel, urls };
  const tags = new Set(DEFAULT_TAGS);
  const attrs: Record<string, readonly string[]> = { ...DEFAULT_ATTRIBUTES };
  if (ugc) {
    tags.delete('img');
    tags.add('details').add('summary');
    attrs.details = ['open'];
  }
  for (const tag of allowedTags ?? []) tags.add(tag);
  for (const [tag, names] of Object.entries(allowedAttributes ?? {})) {
    if (tag !== '*') tags.add(tag);
    attrs[tag] = [...(attrs[tag] ?? []), ...names];
  }
  return { tags, attrs, linkRel, urls };
}

/** `data-` attributes that make the framework do something: a wildcard never lets them in. */
const FRAMEWORK_DATA = /^data-(mixins?|bind|source|list|filters|endpoint|hydrate|rules|rich-text)(-|$)/;
const LINK_ATTRS = new Set(['href', 'cite']);
const IMAGE_ATTRS = new Set(['src', 'poster', 'background']);

/** Elements removed together with their content. */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math',
  'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base', 'frame', 'frameset',
]);

/**
 * Return sanitized HTML: only allowed tags and attributes survive, `href` and
 * `src` go through {@link sanitizeUrl}, comments are removed, and
 * `target="_blank"` links get `rel="noopener noreferrer"`. Scripts, styles,
 * iframes, SVG, MathML and form controls are removed with their content.
 * `null` and `undefined` give `''`.
 */
export function sanitizeHtml(html: unknown, options: SanitizeOptions = {}): string {
  if (html === null || html === undefined) return '';
  const policy = resolvePolicy(options);
  const doc = new DOMParser().parseFromString(`<body>${String(html)}</body>`, 'text/html');
  cleanChildren(doc.body, policy);
  return doc.body.innerHTML;
}

function cleanChildren(parent: Element, policy: Policy): void {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.COMMENT_NODE || node.nodeType === Node.PROCESSING_INSTRUCTION_NODE) {
      node.remove();
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (DROP_WITH_CONTENT.has(tag)) {
      el.remove();
      continue;
    }
    cleanChildren(el, policy);
    if (!policy.tags.has(tag)) {
      // Unwrap: keep the (already cleaned) children, drop the element.
      el.replaceWith(...Array.from(el.childNodes));
      continue;
    }
    cleanAttributes(el, tag, policy);
  }
}

function cleanAttributes(el: Element, tag: string, { attrs, linkRel, urls }: Policy): void {
  // (Own keys only: a tag named `constructor` must not find Object.prototype's.)
  const names = [...(attrs['*'] ?? []), ...(Object.hasOwn(attrs, tag) ? attrs[tag] : [])];
  const allowed = new Set(names);
  const families = names.filter(n => n.endsWith('-*')).map(n => n.slice(0, -1));
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const ok = allowed.has(name) || (families.some(prefix => name.startsWith(prefix)) && !FRAMEWORK_DATA.test(name));
    if (!ok || name.startsWith('on') || (name === 'srcset' && urls.image)) {
      el.removeAttribute(attr.name);
      continue;
    }
    const kind = LINK_ATTRS.has(name) ? 'link' : IMAGE_ATTRS.has(name) ? 'image' : null;
    if (!kind) continue;
    const safe = sanitizeUrl(attr.value, kind);
    if (safe && passes(safe, urls[kind])) el.setAttribute(attr.name, safe);
    else el.removeAttribute(attr.name);
  }
  if (tag === 'a' || tag === 'area') {
    const blank = el.getAttribute('target')?.toLowerCase() === '_blank';
    const rel = new Set([...linkRel.split(/\s+/), ...(blank ? ['noopener', 'noreferrer'] : [])].filter(Boolean));
    if (rel.size) el.setAttribute('rel', [...rel].join(' '));
  }
}

/** Whether a URL (already safe to use) goes somewhere the policy allows. Relative URLs are resolved against the page. */
function passes(value: string, policy: UrlPolicy | undefined): boolean {
  if (!policy) return true;
  let url: URL;
  try {
    url = new URL(value, document.baseURI);
  } catch {
    return false;
  }
  if (typeof policy === 'function') return policy(url);
  return policy.some(entry => (/^[a-z][a-z0-9+.-]*:$/i.test(entry) ? url.protocol === entry.toLowerCase() : url.origin !== 'null' && url.origin === originOf(entry)));
}

function originOf(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** Plain text of an HTML string (its `textContent`, parsed inertly). `null` and `undefined` give `''`. */
export function htmlToText(html: unknown): string {
  if (html === null || html === undefined) return '';
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  return doc.body.textContent ?? '';
}
