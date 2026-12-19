/**
 * `<a-pagination>`: page links that are real links.
 *
 * ```html
 * <a-pagination page="3" pages="41" href="/forums/t/12-hello/?page={page}"></a-pagination>
 * ```
 *
 * It renders first, previous, the pages around the current one, next, last
 * and a "Go to page" field, all as `<a href>`s that crawlers, middle clicks
 * and "Copy link" understand. To load pages without a full navigation, cancel
 * `pagination:navigate` and set `page` when yours has loaded:
 *
 * ```ts
 * pager.addEventListener('pagination:navigate', e => {
 *   e.preventDefault();
 *   void loadPage(e.detail.page).then(() => (pager.page = e.detail.page));
 * });
 * ```
 *
 * With `data-hydrate` it keeps the server's markup until the page changes.
 *
 * Event: `pagination:navigate` (`{ page, href }`), cancelable.
 *
 * @module components/pagination
 */

import { Component } from '../components/component';
import { defineComponent } from '../components/decorators';
import { sanitizeUrl } from '../utils/url';

/** The events `<a-pagination>` fires, by name, with their `detail`. */
export interface PaginationEvents {
  /** A page was picked. Cancel it to load the page yourself; otherwise the browser follows the link. */
  'pagination:navigate': { page: number; href: string };
}

const whole = (value: string | null, fallback: number, min: number): number => {
  const n = value === null || value.trim() === '' ? NaN : Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(min, n) : fallback;
};

/** `<a-pagination>`: page links that are real links. */
export class Pagination extends Component {
  #ready = false;

  /** `page`, `pages`, `href`, `window` and `aria-label` can change at any time. */
  static get observedAttributes(): string[] {
    return ['page', 'pages', 'href', 'window', 'aria-label'];
  }

  /** Renders the links again. */
  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (this.#ready && before !== after) this.#render();
  }

  /** The current page, from 1 to `pages`. */
  get page(): number {
    return Math.min(whole(this.getAttribute('page'), 1, 1), Math.max(1, this.pages));
  }

  /** Show another page as current (sets the attribute; fires no event). */
  set page(page: number) {
    this.setAttribute('page', String(page));
  }

  /** How many pages there are. */
  get pages(): number {
    return whole(this.getAttribute('pages'), 1, 0);
  }

  /** Change how many pages there are (sets the attribute). */
  set pages(pages: number) {
    this.setAttribute('pages', String(pages));
  }

  /** The URL of a page: `href` with `{page}` filled in (`''` if that's not a safe URL). */
  hrefFor(page: number): string {
    return sanitizeUrl((this.getAttribute('href') ?? '?page={page}').replaceAll('{page}', String(page)));
  }

  protected override onConnected(): void {
    if (!this.#ready) {
      this.#ready = true;
      if (!this.hasAttribute('data-hydrate') || !this.querySelector('a[href]')) this.#render();
    }
    this.listen(this, 'click', (e: Event) => this.#onClick(e as MouseEvent));
    this.listen(this, 'submit', (e: Event) => this.#onSubmit(e));
  }

  #render(): void {
    const { page, pages } = this;
    // Keep keyboard users where they were.
    const focused = this.contains(document.activeElement) ? (document.activeElement as HTMLElement).closest<HTMLElement>('[data-control]')?.dataset.control : undefined;
    if (pages <= 1) {
      this.replaceChildren();
      return;
    }
    const nav = document.createElement('nav');
    nav.className = 'ar-pagination';
    nav.setAttribute('aria-label', this.getAttribute('aria-label') || 'Pagination');
    const list = document.createElement('ul');
    list.className = 'ar-pagination__list';

    const item = (target: number, text: string, label: string, control: string, rel?: string): void => {
      const link = document.createElement('a');
      link.className = 'ar-pagination__link';
      link.textContent = text;
      link.setAttribute('aria-label', label);
      link.dataset.control = control;
      if (control !== 'page' && target === page) {
        // At either end: still there, so nothing moves, but not a link.
        link.setAttribute('role', 'link');
        link.setAttribute('aria-disabled', 'true');
      } else {
        link.dataset.page = String(target);
        link.setAttribute('href', this.hrefFor(target));
        if (rel) link.rel = rel;
        if (control === 'page' && target === page) link.setAttribute('aria-current', 'page');
      }
      const li = document.createElement('li');
      li.append(link);
      list.append(li);
    };
    const gap = (): void => {
      const li = document.createElement('li');
      li.className = 'ar-pagination__gap';
      li.setAttribute('aria-hidden', 'true');
      li.textContent = '…';
      list.append(li);
    };

    const around = whole(this.getAttribute('window'), 2, 0);
    const from = Math.max(1, page - around);
    const to = Math.min(pages, page + around);
    item(1, '«', 'First page', 'first');
    item(Math.max(1, page - 1), '‹', 'Previous page', 'prev', 'prev');
    if (from > 1) gap();
    for (let p = from; p <= to; p++) item(p, String(p), `Page ${p}`, 'page');
    if (to < pages) gap();
    item(Math.min(pages, page + 1), '›', 'Next page', 'next', 'next');
    item(pages, '»', 'Last page', 'last');

    const form = document.createElement('form');
    form.className = 'ar-pagination__go';
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'number', name: 'page', min: '1', max: String(pages), step: '1', required: true, className: 'ar-pagination__input' });
    input.dataset.control = 'go';
    label.append('Go to page ', input);
    const go = Object.assign(document.createElement('button'), { type: 'submit', textContent: 'Go', className: 'ar-pagination__button' });
    form.append(label, go);
    nav.append(list, form);
    this.replaceChildren(nav);

    if (focused) {
      (nav.querySelector<HTMLElement>(`[data-control="${focused}"]:is([href], input)${focused === 'page' ? '[aria-current]' : ''}`)
        ?? nav.querySelector<HTMLElement>('[aria-current]'))?.focus();
    }
  }

  /** The page a link goes to: `data-page`, or (in the server's markup) the page whose URL it has. */
  #pageOf(link: HTMLAnchorElement): number | null {
    if (link.dataset.page) return whole(link.dataset.page, 1, 1);
    // Which characters of the URL are the page number? The ones that differ when the page does.
    const resolve = (page: string): string => new URL((this.getAttribute('href') ?? '?page={page}').replaceAll('{page}', page), document.baseURI).href;
    try {
      const [before, ...rest] = resolve('0987654321').split('0987654321');
      const { href } = link;
      if (!rest.length || !href.startsWith(before)) return null;
      const page = /^\d+/.exec(href.slice(before.length))?.[0];
      return page && resolve(page) === href ? Number(page) : null;
    } catch {
      return null;
    }
  }

  #onClick(e: MouseEvent): void {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    // Anything but a plain click (a new tab, a download) is the browser's.
    if (!link || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (link.target && link.target !== '_self')) return;
    const page = this.#pageOf(link);
    if (page !== null && !this.emit<PaginationEvents['pagination:navigate']>('pagination:navigate', { page, href: link.href })) e.preventDefault();
  }

  #onSubmit(e: Event): void {
    const input = (e.target as HTMLFormElement).querySelector<HTMLInputElement>('input[type="number"], input[name="page"]');
    if (!input) return;
    e.preventDefault();
    const page = Math.min(whole(input.value, this.page, 1), Math.max(1, this.pages));
    const href = this.hrefFor(page);
    if (!href) return;
    const url = new URL(href, document.baseURI).href;
    if (this.emit<PaginationEvents['pagination:navigate']>('pagination:navigate', { page, href: url })) window.location.assign(url);
    else input.value = '';
  }
}

/** Define `<a-pagination>` (idempotent). `import 'arethesis/components/pagination'` calls this. */
export function definePagination(): void {
  defineComponent({ tag: 'a-pagination' })(Pagination);
}
