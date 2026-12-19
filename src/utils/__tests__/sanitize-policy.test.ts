import { describe, expect, it } from 'vitest';
import { DEFAULT_ATTRIBUTES, DEFAULT_TAGS, sanitizeHtml } from '../sanitize';

describe('sanitizeHtml presets and policies', () => {
  it('ugc keeps spoilers, drops images and forces rel', () => {
    expect(sanitizeHtml('<details open><summary>S</summary>x</details>', { preset: 'ugc' })).toBe('<details open=""><summary>S</summary>x</details>');
    expect(sanitizeHtml('a<img src="/x.png">b', { preset: 'ugc' })).toBe('ab');
    expect(sanitizeHtml('<a href="/x" rel="follow">x</a>', { preset: 'ugc' })).toBe('<a href="/x" rel="nofollow ugc noopener">x</a>');
    expect(sanitizeHtml('<a href="/x" target="_BLANK">x</a>', { preset: 'ugc' })).toContain('rel="nofollow ugc noopener noreferrer"');
  });

  it('adds to a preset, and replaces without one', () => {
    const extra = { '*': ['data-*'], img: ['src', 'alt', 'loading'] };
    expect(sanitizeHtml('<a href="/x">x</a><img src="/a.png" loading="lazy"><p data-post="1" class="k">q</p>', { preset: 'ugc', allowedAttributes: extra }))
      .toBe('<a href="/x" rel="nofollow ugc noopener">x</a><img src="/a.png" loading="lazy"><p data-post="1" class="k">q</p>');
    expect(sanitizeHtml('<p class="k" data-post="1"><a href="/x">x</a></p>', { allowedAttributes: { '*': ['data-*'] } })).toBe('<p data-post="1"><a>x</a></p>');
    expect(sanitizeHtml('<script>1</script>', { preset: 'ugc', allowedTags: ['script'] })).toBe('');
  });

  it('a data-* wildcard leaves out what the framework acts on, unless named', () => {
    const html = '<p data-mixin="tooltip" data-mixin-tooltip-content="x" data-bind="a" data-source="T:1" data-src="u" data-post="3">x</p>';
    expect(sanitizeHtml(html, { allowedAttributes: { p: ['data-*'] } })).toBe('<p data-src="u" data-post="3">x</p>');
    expect(sanitizeHtml('<p data-source="x" onclick="1">x</p>', { allowedAttributes: { p: ['data-*', 'data-source', 'onclick', 'on-*'] } })).toBe('<p data-source="x">x</p>');
  });

  it('applies a URL policy after resolving the URL', () => {
    const origin = new URL(document.baseURI).origin;
    const image = (src: string, policy: ((u: URL) => boolean) | string[]) => sanitizeHtml(`<img src="${src}">`, { urlPolicy: { image: policy } }) !== '<img>';
    if (origin !== 'null') {
      expect(image('/a.png', [origin])).toBe(true);
      expect(image('/a.png', url => url.origin === origin)).toBe(true);
    }
    expect(image('//evil.example/a.png', ['https://ok.example'])).toBe(false);
    expect(image('https://ok.example/a.png', ['https://ok.example/'])).toBe(true);
    expect(image('https://ok.example.evil/a.png', ['https://ok.example'])).toBe(false);
    expect(image('data:image/png;base64,AA', ['https:'])).toBe(false);
    expect(image('data:image/png;base64,AA', ['data:'])).toBe(true);
    // The policy can't widen what sanitizeUrl allows.
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>', { urlPolicy: { link: () => true } })).toBe('<a>x</a>');
    expect(sanitizeHtml('<a href="mailto:a@b.c">x</a>', { urlPolicy: { link: ['https:'] } })).toBe('<a>x</a>');
    expect(sanitizeHtml('<img srcset="//evil/x 1x">', { allowedAttributes: { img: ['srcset'] }, urlPolicy: { image: ['https:'] } })).toBe('<img>');
  });

  it('exports frozen defaults, and is not confused by inherited names', () => {
    expect(Object.isFrozen(DEFAULT_TAGS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_ATTRIBUTES)).toBe(true);
    expect(Object.isFrozen(DEFAULT_ATTRIBUTES.a)).toBe(true);
    expect(sanitizeHtml('<constructor a="1">x</constructor>', { allowedTags: ['constructor'] })).toBe('<constructor>x</constructor>');
  });
});
