// Builds the documentation section of the GitHub Pages site from docs/**/*.md.
//
// Every guide is rendered at build time with the library's own Markdown
// renderer (src/kit/markdown/render.ts), then written as a static page into
// examples/docs/<slug>/index.html, which the examples' Vite build picks up
// like any other page. The pages share examples/shared/docs.ts for the site
// chrome, search (in the command palette) and copy buttons.
//
//   node scripts/build-docs.mjs           build once
//   node scripts/build-docs.mjs --watch   rebuild when a guide changes
//
// Links between guides (`http.md#retries`) become links between pages, and
// links to other files in the repository point at GitHub.
import { mkdirSync, readdirSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = resolve(root, 'docs');
const OUT = resolve(root, 'examples/docs');
const SEARCH_OUT = resolve(root, 'examples/public/docs/search.json');
const REPO = 'https://github.com/aideendewinter/arethesis';
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

/**
 * The sidebar, in order. Each entry is a path under docs/ without `.md`.
 * Any guide not listed here still gets a page, under "More".
 */
const NAV = [
  ['Start here', ['README', 'getting-started', 'installation', 'concepts']],
  ['Guides', ['configuration', 'data', 'http', 'components', 'binding', 'realtime', 'collaboration', 'mixins', 'text-and-input', 'utilities', 'plugins', 'security']],
  ['Component kit', ['component-kit', 'kit/theming', 'kit/data-table', 'kit/sheet', 'kit/chart', 'kit/list', 'kit/form', 'kit/flex-view', 'kit/kanban', 'kit/combobox', 'kit/tabs', 'kit/dialog', 'kit/toast', 'kit/tree', 'kit/calendar', 'kit/presence', 'kit/countdown', 'kit/pagination', 'kit/diff', 'kit/command-palette', 'kit/markdown-editor']],
];

// ── Rendering ──────────────────────────────────────────────────────────────

/** Load the library's Markdown renderer from source, with a DOM for its sanitizer. */
async function loadRenderer() {
  const window = new Window();
  for (const key of ['DOMParser', 'Node', 'NodeFilter', 'document', 'HTMLElement', 'Element', 'DocumentFragment']) {
    if (!(key in globalThis)) globalThis[key] = window[key];
  }
  const vite = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    return await vite.ssrLoadModule('/src/kit/markdown/render.ts');
  } finally {
    await vite.close();
  }
}

const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripTags = s => decode(s.replace(/<[^>]*>/g, ''));

/** GitHub's heading anchors, so links work both here and on GitHub. */
function slugger() {
  const seen = new Map();
  return text => {
    const base = text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };
}

// ── Syntax highlighting (build time, a few languages, good enough for docs) ─

const span = (cls, text) => `<span class="tok-${cls}">${escape(text)}</span>`;

/** Split `code` with `pattern` (whose groups are named after token classes) and escape the rest. */
function tokenize(code, pattern, plain = escape) {
  let out = '';
  let last = 0;
  for (const m of code.matchAll(pattern)) {
    out += plain(code.slice(last, m.index));
    const [cls, text] = Object.entries(m.groups).find(([, v]) => v !== undefined);
    out += span(cls, text);
    last = m.index + m[0].length;
  }
  return out + plain(code.slice(last));
}

const JS_KEYWORDS = 'import|from|export|default|const|let|var|async|await|function|return|new|class|extends|implements|if|else|for|of|in|while|do|switch|case|break|continue|try|catch|finally|throw|static|type|interface|enum|declare|readonly|private|protected|public|abstract|keyof|typeof|instanceof|as|satisfies|void|this|super|get|set|yield|delete';
const JS = new RegExp(
  [
    String.raw`(?<c>\/\/[^\n]*|\/\*[\s\S]*?\*\/)`,
    String.raw`(?<s>\`(?:\\[\s\S]|[^\`])*\`|'(?:\\.|[^'\n])*'|"(?:\\.|[^"\n])*")`,
    String.raw`(?<d>@[A-Za-z_]\w*)`,
    String.raw`(?<k>\b(?:${JS_KEYWORDS})\b)`,
    String.raw`(?<n>\b(?:true|false|null|undefined|NaN|Infinity)\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?n?\b)`,
    String.raw`(?<t>\b[A-Z][A-Za-z0-9_]*\b)`,
  ].join('|'),
  'g',
);
const JSON_RE = /(?<a>"(?:\\.|[^"\\])*"(?=\s*:))|(?<s>"(?:\\.|[^"\\])*")|(?<n>\b(?:true|false|null)\b|-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)/g;
const CSS = /(?<c>\/\*[\s\S]*?\*\/)|(?<s>"[^"\n]*"|'[^'\n]*')|(?<a>--[\w-]+|\b[a-z-]+(?=\s*:(?!:)))|(?<k>@[\w-]+|!important)|(?<n>#[\da-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|rem|em|%|s|ms|vh|vw|ch|fr|deg)?\b)/g;
const BASH = /(?<c>(?:^|(?<=\s))#[^\n]*)|(?<s>"(?:\\.|[^"])*"|'[^']*')|(?<k>^\s*\$ |\b(?:npm|npx|pnpm|yarn|bun|deno|node|nvm|brew|winget|choco|scoop|apt|sudo|curl|corepack|git|cd|mkdir|fnm|volta|dnf|pacman|export|set)\b)|(?<d>(?:^|(?<=\s))--?[\w-]+)/gm;

function highlightHtml(code) {
  // Tags and attributes; <script>/<style> bodies are highlighted as JS/CSS.
  const TAG = /(?<c><!--[\s\S]*?-->)|<(\/?)([A-Za-z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  let out = '';
  let last = 0;
  let inner = null;
  for (const m of code.matchAll(TAG)) {
    const before = code.slice(last, m.index);
    out += inner ? inner(before) : escape(before);
    last = m.index + m[0].length;
    if (m.groups.c) {
      out += span('c', m[0]);
      continue;
    }
    const [, , close, name, attrs, selfClose] = m;
    const attrHtml = attrs.replace(/(\s+)([^\s"'>/=]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+))?/g, (_, ws, attr, eq, value) =>
      `${ws}${span('a', attr)}${eq ? escape(eq) + span('s', value) : ''}`,
    );
    out += `${escape('<' + close)}${span('t', name)}${attrHtml}${escape(selfClose + '>')}`;
    const lower = name.toLowerCase();
    if (!close && lower === 'script') inner = s => tokenize(s, JS);
    else if (!close && lower === 'style') inner = s => tokenize(s, CSS);
    else if (close) inner = null;
  }
  return out + (inner ? inner(code.slice(last)) : escape(code.slice(last)));
}

function highlight(lang, code) {
  switch (lang) {
    case 'ts': case 'typescript': case 'js': case 'javascript': case 'mjs': case 'tsx': case 'jsx':
      return tokenize(code, JS);
    case 'json': case 'jsonc':
      return tokenize(code, JSON_RE);
    case 'css':
      return tokenize(code, CSS);
    case 'html': case 'xml': case 'svg':
      return highlightHtml(code);
    case 'bash': case 'sh': case 'shell': case 'powershell': case 'ps1': case 'console':
      return tokenize(code, BASH);
    default:
      return escape(code);
  }
}

// ── Pages ──────────────────────────────────────────────────────────────────

/** All guides as paths relative to docs/, without `.md`. */
function findGuides(dir = DOCS, base = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name !== 'api') out.push(...findGuides(join(dir, entry.name), posix.join(base, entry.name)));
    } else if (entry.name.endsWith('.md')) out.push(posix.join(base, entry.name.slice(0, -3)));
  }
  return out.sort();
}

/** Where a guide lives on the site, relative to the docs root: `index.html` for README, else `<slug>/`. */
const pageDir = slug => (slug === 'README' ? '' : `${slug}/`);
/** A relative URL from one guide's page to another (with an optional #hash). */
function linkBetween(from, to, hash = '') {
  const rel = posix.relative(posix.join('/', pageDir(from)), posix.join('/', pageDir(to)));
  return `${rel ? `${rel}/` : './'}${hash}`;
}

function rewriteLinks(html, slug, guides) {
  return html.replace(/<a href="([^"]*)"/g, (whole, rawHref) => {
    const href = decode(rawHref);
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(href)) return whole;
    const [path, hash = ''] = href.split('#');
    const target = posix.normalize(posix.join(posix.dirname(slug), path));
    const anchor = hash ? `#${hash}` : '';
    // Another guide.
    const guide = target.replace(/\.md$/, '').replace(/\/$/, '/README');
    if (path.endsWith('.md') && guides.includes(guide)) return `<a href="${escape(linkBetween(slug, guide, anchor))}"`;
    if (target === 'api' || target.startsWith('api/')) {
      const toRoot = posix.relative(posix.join('/', pageDir(slug)), '/') || '.';
      return `<a href="${escape(`${toRoot}/../api/${anchor}`)}"`;
    }
    // Anything else in the repository: on GitHub.
    const repoPath = posix.normalize(posix.join('docs', posix.dirname(slug), path));
    if (repoPath.startsWith('..')) return whole;
    const kind = /\.[a-z]+$/i.test(repoPath) ? 'blob' : 'tree';
    return `<a href="${escape(`${REPO}/${kind}/main/${repoPath}${anchor}`)}"`;
  });
}

function renderPage(renderMarkdown, slug, source, guides) {
  const slugify = slugger();
  const headings = [];
  let html = renderMarkdown(source).replace(/ data-line="\d+"/g, '');
  html = html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_, level, inner) => {
    const text = stripTags(inner).trim();
    const id = slugify(text);
    headings.push({ level: Number(level), text, id });
    const anchor = level === '1' ? '' : `<a class="docs-anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>`;
    return `<h${level} id="${id}">${inner}${anchor}</h${level}>`;
  });
  html = html.replace(/<pre><code(?: class="language-([\w+-]+)")?>([\s\S]*?)<\/code><\/pre>/g, (_, lang = '', code) => {
    const label = lang ? ` data-lang="${escape(lang)}"` : '';
    return `<div class="docs-code"${label}><pre tabindex="0"><code${lang ? ` class="language-${lang}"` : ''}>${highlight(lang.toLowerCase(), decode(code))}</code></pre></div>`;
  });
  html = html.replace(/<table>/g, '<div class="docs-table" tabindex="0" role="region" aria-label="Table"><table>').replace(/<\/table>/g, '</table></div>');
  html = rewriteLinks(html, slug, guides);
  const title = headings.find(h => h.level === 1)?.text ?? slug;
  const firstPara = /<p>([\s\S]*?)<\/p>/.exec(html);
  const description = firstPara ? stripTags(firstPara[1]).replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  return { html, title, headings, description };
}

/** Split a page into sections (one per h2/h3) for search. */
function searchEntries(slug, page) {
  const entries = [{ title: page.title, page: page.title, url: pageDir(slug), text: page.description, level: 1 }];
  const sections = page.html.split(/(?=<h[23] id=")/);
  for (const section of sections) {
    const m = /^<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/.exec(section);
    if (!m) continue;
    const text = stripTags(section.slice(m[0].length)).replace(/\s+/g, ' ').trim().slice(0, 160);
    entries.push({ title: stripTags(m[3]).replace(/#$/, '').trim(), page: page.title, url: `${pageDir(slug)}#${m[2]}`, text, level: Number(m[1]) });
  }
  return entries;
}

function sidebar(slug, groups, titles) {
  const link = target => {
    const current = target === slug ? ' aria-current="page"' : '';
    return `<li><a href="${escape(linkBetween(slug, target))}"${current}>${escape(titles.get(target))}</a></li>`;
  };
  const toRoot = posix.relative(posix.join('/', pageDir(slug)), '/') || '.';
  return `${groups
    .map(([label, items]) => `<section><h2>${escape(label)}</h2><ul>${items.map(link).join('')}</ul></section>`)
    .join('')}<section><h2>Reference</h2><ul><li><a href="${escape(`${toRoot}/../api/`)}">API reference (TypeDoc)</a></li><li><a href="${REPO}/blob/main/CHANGELOG.md">Changelog</a></li><li><a href="${toRoot}/../index.html">Live examples</a></li></ul></section>`;
}

function toc(headings) {
  const items = headings.filter(h => h.level === 2 || h.level === 3);
  if (items.length < 2) return '';
  return `<nav class="docs-toc" aria-labelledby="docs-toc-title"><h2 id="docs-toc-title">On this page</h2><ul>${items
    .map(h => `<li class="docs-toc__h${h.level}"><a href="#${h.id}">${escape(h.text)}</a></li>`)
    .join('')}</ul></nav>`;
}

function pager(slug, order, titles) {
  const i = order.indexOf(slug);
  const prev = order[i - 1];
  const next = order[i + 1];
  const a = (target, rel, label) =>
    target ? `<a class="docs-pager__${rel}" href="${escape(linkBetween(slug, target))}" rel="${rel}"><span>${label}</span>${escape(titles.get(target))}</a>` : '<span></span>';
  return `<nav class="docs-pager" aria-label="Previous and next">${a(prev, 'prev', 'Previous')}${a(next, 'next', 'Next')}</nav>`;
}

function pageHtml({ slug, page, groups, titles, order }) {
  const depth = pageDir(slug).split('/').length; // docs/ → 1, docs/x/ → 2, docs/kit/x/ → 3
  const toSite = '../'.repeat(depth);
  const toDocs = '../'.repeat(depth - 1) || './';
  const title = slug === 'README' ? 'Arethesis documentation' : `${page.title} · Arethesis docs`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(page.description)}" />
    <meta name="docs-root" content="${toDocs}" />
    <meta name="site-root" content="${toSite}" />
    <script type="module" src="${toSite}shared/docs.ts"></script>
  </head>
  <body class="docs-body">
    <main class="docs">
      <button class="btn btn--ghost docs-menu" type="button" aria-expanded="false" aria-controls="docs-sidebar">Contents</button>
      <nav class="docs-sidebar" id="docs-sidebar" aria-label="Documentation">${sidebar(slug, groups, titles)}</nav>
      <article class="docs-article">
        <div class="ar-prose docs-content">${page.html}</div>
        <p class="docs-edit"><a href="${REPO}/edit/main/docs/${slug}.md">Edit this page on GitHub</a> · Arethesis ${escape(pkg.version)}</p>
        ${pager(slug, order, titles)}
      </article>
      ${toc(page.headings)}
    </main>
  </body>
</html>
`;
}

async function build(renderMarkdown) {
  const guides = findGuides();
  const listed = new Set(NAV.flatMap(([, items]) => items));
  const missing = [...listed].filter(slug => !guides.includes(slug));
  const groups = NAV.map(([label, items]) => [label, items.filter(slug => guides.includes(slug))]);
  const extra = guides.filter(slug => !listed.has(slug));
  if (extra.length) groups.push(['More', extra]);
  const order = groups.flatMap(([, items]) => items);

  const pages = new Map(guides.map(slug => [slug, renderPage(renderMarkdown, slug, readFileSync(resolve(DOCS, `${slug}.md`), 'utf8'), guides)]));
  const titles = new Map([...pages].map(([slug, page]) => [slug, slug === 'README' ? 'Overview' : page.title]));

  rmSync(OUT, { recursive: true, force: true });
  for (const [slug, page] of pages) {
    const file = resolve(OUT, pageDir(slug), 'index.html');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, pageHtml({ slug, page, groups, titles, order }));
  }
  mkdirSync(dirname(SEARCH_OUT), { recursive: true });
  writeFileSync(SEARCH_OUT, JSON.stringify([...pages].flatMap(([slug, page]) => searchEntries(slug, page))));

  console.log(`Built ${pages.size} documentation pages into ${relative(root, OUT)}/`);
  if (missing.length) console.warn(`Listed in the sidebar but missing: ${missing.join(', ')}`);
  if (extra.length) console.warn(`Not in the sidebar (shown under "More"): ${extra.join(', ')}`);
}

const { renderMarkdown } = await loadRenderer();
await build(renderMarkdown);

if (process.argv.includes('--watch')) {
  let timer;
  watch(DOCS, { recursive: true }, (_, file) => {
    if (!file?.endsWith('.md')) return;
    clearTimeout(timer);
    timer = setTimeout(() => build(renderMarkdown).catch(err => console.error(err)), 100);
  });
  console.log('Watching docs/ for changes…');
}

