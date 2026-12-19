import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getArethesis } from '../../core/arethesis';
import '../elements/pagination';
import type { Pagination } from '../pagination';
import { flush } from '../../../test/helpers';

async function mount(attrs: string, inner = ''): Promise<Pagination> {
  document.body.innerHTML = `<a-pagination ${attrs}>${inner}</a-pagination>`;
  await flush();
  return document.querySelector<Pagination>('a-pagination')!;
}
const text = (el: Element) => Array.from(el.querySelectorAll('li')).map(li => li.textContent).join(' ');
const link = (el: Element, label: string) => el.querySelector<HTMLAnchorElement>(`a[aria-label="${label}"]`)!;
const click = (el: Element, init: MouseEventInit = {}) => {
  const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};

describe('<a-pagination>', () => {
  beforeEach(() => void getArethesis());

  it('renders real links around the current page', async () => {
    const el = await mount('page="10" pages="41" href="/t/12/?page={page}"');
    expect(text(el)).toBe('« ‹ … 8 9 10 11 12 … › »');
    expect(el.querySelector('nav')!.getAttribute('aria-label')).toBe('Pagination');
    expect(el.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(link(el, 'Page 10').getAttribute('aria-current')).toBe('page');
    expect(link(el, 'Next page').getAttribute('href')).toBe('/t/12/?page=11');
    expect(link(el, 'Next page').rel).toBe('next');
    expect(link(el, 'Last page').getAttribute('href')).toBe('/t/12/?page=41');
    el.setAttribute('window', '0');
    expect(text(el)).toBe('« ‹ … 10 … › »');
  });

  it('has no dead links at the ends, and nothing for a single page', async () => {
    const el = await mount('page="1" pages="3"');
    expect(text(el)).toBe('« ‹ 1 2 3 › »');
    expect(link(el, 'Previous page').hasAttribute('href')).toBe(false);
    expect(link(el, 'First page').getAttribute('aria-disabled')).toBe('true');
    el.page = 99;
    expect(el.page).toBe(3);
    expect(link(el, 'Next page').hasAttribute('href')).toBe(false);
    el.pages = 1;
    expect(el.children).toHaveLength(0);
  });

  it('refuses unsafe URLs', async () => {
    const el = await mount('page="1" pages="3" href="javascript:go({page})"');
    expect(el.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('fires a cancelable pagination:navigate for plain clicks only', async () => {
    const el = await mount('page="3" pages="9" href="/x/{page}"');
    const seen: number[] = [];
    let cancel = true;
    el.addEventListener('pagination:navigate', e => {
      seen.push((e as CustomEvent).detail.page);
      if (cancel) e.preventDefault();
    });
    expect(click(link(el, 'Next page')).defaultPrevented).toBe(true);
    expect(click(link(el, 'Page 5'), { ctrlKey: true }).defaultPrevented).toBe(false);
    cancel = false;
    expect(click(link(el, 'Page 5')).defaultPrevented).toBe(false);
    expect(seen).toEqual([4, 5]);
  });

  it('goes to a typed page, within range', async () => {
    const el = await mount('page="3" pages="9" href="/x/{page}"');
    const seen = vi.fn((e: Event) => e.preventDefault());
    el.addEventListener('pagination:navigate', seen);
    el.querySelector('input')!.value = '50';
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    el.querySelector('form')!.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect((seen.mock.calls[0][0] as CustomEvent).detail.page).toBe(9);
  });

  it('keeps focus on the same control when the page changes', async () => {
    const el = await mount('page="7" pages="9" href="/x/{page}"');
    link(el, 'Next page').focus();
    el.page = 8;
    expect(document.activeElement).toBe(link(el, 'Next page'));
    el.page = 9; // no next page any more
    expect(document.activeElement).toBe(link(el, 'Page 9'));
  });

  it('adopts server markup with data-hydrate', async () => {
    const el = await mount('data-hydrate page="1" pages="3" href="https://s.example/t/?page={page}"', '<nav id="mine"><a href="https://s.example/t/?page=2">2</a><a href="https://s.example/about">About</a></nav>');
    expect(el.querySelector('#mine')).not.toBeNull();
    const seen: number[] = [];
    el.addEventListener('pagination:navigate', e => {
      e.preventDefault();
      seen.push((e as CustomEvent).detail.page);
    });
    const [two, about] = el.querySelectorAll('a');
    click(two);
    expect(click(about).defaultPrevented).toBe(false);
    expect(seen).toEqual([2]);
    el.page = 2;
    expect(el.querySelector('#mine')).toBeNull();
    expect(link(el, 'Page 2').getAttribute('aria-current')).toBe('page');
  });
});
