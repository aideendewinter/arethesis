import 'arethesis/components';
import { caretCompleteMixin, caretTrigger, html, poll, sanitizeHtml, selectionMenuMixin, setHtml, type SanitizeOptions } from 'arethesis';
import { confirm, renderMarkdown, type Countdown, type Diff, type MarkdownEditor, type Pagination } from 'arethesis/components';
import { startApp } from '../shared/boot';
import { mountShell, toast } from '../shared/shell';
import source from './main.ts?raw';

mountShell({
  page: 'forum',
  title: 'Forum',
  description: 'The pieces of a message board: an editor with its own commands, mentions, uploads and server-side preview, links for every page, live countdowns, polite polling and an edit history.',
  features: ['<a-markdown-editor>', 'caret-complete', '<a-pagination>', '<a-countdown>', '<a-diff>', 'poll', 'selection-menu'],
  source,
});
await startApp('forum', { persistence: false }, { live: false });

const $ = <T extends Element>(selector: string): T => document.querySelector<T>(selector)!;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

interface Member { handle: string; name: string }
interface Smiley { name: string; emoji: string }
const MEMBERS: Member[] = [
  { handle: 'socrates', name: 'Socrates of Alopece' }, { handle: 'sophroniscus', name: 'Sophroniscus' }, { handle: 'solon', name: 'Solon of Athens' },
  { handle: 'heraclitus', name: 'Heraclitus of Ephesus' }, { handle: 'hypatia', name: 'Hypatia of Alexandria' }, { handle: 'cratylus', name: 'Cratylus' },
];
const SMILEYS: Smiley[] = [{ name: 'smile', emoji: '🙂' }, { name: 'blush', emoji: '😊' }, { name: 'thinking', emoji: '🤔' }, { name: 'wave', emoji: '🌊' }, { name: 'scroll', emoji: '📜' }];

// ── The topic ──────────────────────────────────────────────────────────────

const LINES = ['On those who step into the same rivers, other and other waters flow.', 'Then you can’t step into the same river even once.', 'What do you mean by “same”? Let us begin there.', 'A river is its banks, its course and its name, not its water.'];
const posts = $<HTMLElement>('#posts');
function showPage(page: number): void {
  setHtml(posts, html`${[0, 1].map(i => {
    const id = (page - 1) * 2 + i + 1;
    const author = MEMBERS[(id + 2) % MEMBERS.length].handle;
    return html`<article class="card" data-post="${id}" data-author="${author}"><h3>${author} <span class="hint">#${id}</span></h3><p>${LINES[(id - 1) % LINES.length]}</p></article>`;
  })}`);
}

const pager = $<Pagination>('#pager');
const pageOf = () => Number(new URLSearchParams(location.search).get('page')) || 1;
const go = () => {
  pager.page = pageOf();
  showPage(pager.page);
};
go();
pager.addEventListener('pagination:navigate', e => {
  e.preventDefault();
  history.pushState(null, '', (e as CustomEvent<{ href: string }>).detail.href);
  go();
});
window.addEventListener('popstate', go);

// ── The editor ─────────────────────────────────────────────────────────────

const editor = $<MarkdownEditor>('#editor');
const textarea = $<HTMLTextAreaElement>('#reply');
const fileInput = $<HTMLInputElement>('#file');

editor.addCommand({
  id: 'spoiler',
  label: 'Spoiler',
  icon: '<svg viewBox="0 0 20 20"><path d="M2.5 10s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5zM4 16L16 4"/></svg>',
  shortcut: 'Mod+Shift+S',
  after: 'quote',
  run: ed => ed.wrapSelection(':::spoiler\n', '\n:::', { block: true }),
});
editor.addCommand({ id: 'attach', label: 'Attach images', icon: '<svg viewBox="0 0 20 20"><path d="M14.5 9.5l-5 5a3 3 0 0 1-4.2-4.2l6-6a2 2 0 0 1 2.8 2.8l-6 6a1 1 0 0 1-1.4-1.4l5-5"/></svg>', after: 'link', run: () => fileInput.click() });
editor.removeCommand('task');
fileInput.addEventListener('change', () => {
  void editor.addFiles(fileInput.files ?? []);
  fileInput.value = '';
});

// Uploads, pretending to take a while.
const uploads = new Map<string, string>();
async function upload(file: File): Promise<string> {
  await wait(900);
  if (!file.type.startsWith('image/')) throw new Error('Only images can be attached');
  const id = String(uploads.size + 1);
  uploads.set(id, URL.createObjectURL(file));
  return id;
}
editor.onFiles = async (files, { insertPlaceholder }) => {
  for (const file of files) {
    const placeholder = insertPlaceholder(`![Uploading ${file.name}…]()`);
    try {
      placeholder.replace(`![${file.name}](attachment:${await upload(file)})`);
    } catch (error) {
      placeholder.remove();
      throw error;
    }
  }
};
editor.on<{ error: Error }>('editor:error', ({ error }) => toast(error.message, 'error'));

// What a server would do: render its own syntax too. The editor sanitizes the result.
const POSTS: SanitizeOptions = { preset: 'ugc', allowedAttributes: { img: ['src', 'alt'] } };
editor.previewDebounce = 250;
editor.previewSanitize = POSTS;
editor.previewRenderer = async (markdown, { signal }) => {
  await wait(150);
  signal.throwIfAborted();
  const body = markdown.replace(/\(attachment:(\d+)\)/g, (_, id: string) => `(${uploads.get(id) ?? ''})`);
  return body.split(/^(:::spoiler\n[\s\S]*?\n:::)$/m).map(part => {
    const spoiler = /^:::spoiler\n([\s\S]*)\n:::$/.exec(part);
    return spoiler ? `<details><summary>Spoiler</summary>${renderMarkdown(spoiler[1])}</details>` : renderMarkdown(part);
  }).join('');
};

caretCompleteMixin(textarea, {
  triggers: [
    caretTrigger<Member>({
      trigger: '@',
      // As a server would: anyone whose handle starts with the query.
      source: async query => {
        await wait(60);
        return MEMBERS.filter(m => m.handle.startsWith(query.toLowerCase()));
      },
      render: m => m.handle,
      insert: m => `@${m.handle} `,
    }),
    caretTrigger<Smiley>({ trigger: ':', pattern: /:([a-z0-9_+-]{2,})$/, source: SMILEYS, match: s => s.name, render: s => `${s.emoji} ${s.name}`, insert: s => s.emoji }),
  ],
});

// Quote what's selected, from whichever post it's in.
selectionMenuMixin(posts, {
  items: range => [{ label: 'Quote', action: 'quote', icon: '❝', disabled: !postOf(range) }],
  onSelect: (_action, range, text) => {
    const post = postOf(range);
    if (!post) return;
    const quoted = text.trim().split('\n').map(line => `> ${line}`).join('\n');
    editor.insertText(`> **${post.dataset.author}** wrote (#${post.dataset.post}):\n${quoted}\n\n`);
  },
});
/** The one post a selection is in, or null if it spans several. */
function postOf(range: Range): HTMLElement | null {
  const node = range.commonAncestorContainer;
  return (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-post]') ?? null;
}

// ── The side ───────────────────────────────────────────────────────────────

const change = $<HTMLButtonElement>('#change-handle');
const countdown = $<Countdown>('#countdown');
countdown.addEventListener('countdown:end', () => (change.disabled = false));
countdown.to = new Date(Date.now() + 8000);
change.addEventListener('click', () => void confirm({
  title: 'Change your handle to “hypatia”?',
  body: sanitizedNote('You can change it <strong>three times</strong> a year.'),
  confirmLabel: 'Change it',
  acknowledge: 'I understand my handle and posts are public',
}).then(ok => ($('#handle-result').textContent = ok ? 'You’re hypatia now.' : 'Nothing changed.')));

function sanitizedNote(markup: string): HTMLElement {
  const p = document.createElement('p');
  p.innerHTML = sanitizeHtml(markup, POSTS);
  return p;
}

let unread = 0;
const notifications = poll(() => ++unread, { every: 15_000 });
notifications.subscribe(count => ($('#unread').textContent = String(count)));
$('#bell').addEventListener('click', () => notifications.refresh());

$<HTMLInputElement>('#split').addEventListener('change', e => $<Diff>('#diff').setAttribute('layout', (e.target as HTMLInputElement).checked ? 'split' : 'inline'));
