import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { MixinRegistry, applyMixin, mixinRegistry } from '../registry';
import { tooltipMixin } from '../tooltip';
import type { IntentInstance } from '../intent';
import type { ListboxInstance, MixinInstance, SortDetail, TooltipInstance, TooltipOptions } from '../types';
import type { JsonObject } from '../../utils/values';

interface AutosizeOptions { max?: number }
interface AutosizeInstance extends MixinInstance<AutosizeOptions> { resize(): void }

// How an app or plugin adds its own mixin to the map.
declare module '../types' {
  interface BuiltInMixins {
    'test-autosize': { options: AutosizeOptions; instance: AutosizeInstance };
  }
}

describe('mixin typing', () => {
  it('types applyMixin and get by name, and falls back for other names', () => {
    // Type-level checks: tsc verifies them, so the function is never called.
    const checks = (el: HTMLElement, someName: string): void => {
      expectTypeOf(applyMixin(el, 'tooltip', { content: 'x' })).toEqualTypeOf<TooltipInstance | null>();
      expectTypeOf(applyMixin(el, 'tooltip')).toEqualTypeOf<TooltipInstance | null>();
      expectTypeOf(applyMixin(el, 'listbox', { options: ['a'] })).toEqualTypeOf<ListboxInstance | null>();
      expectTypeOf(applyMixin(el, 'intent')).toEqualTypeOf<IntentInstance | null>();
      expectTypeOf(applyMixin(el, 'test-autosize', { max: 3 })).toEqualTypeOf<AutosizeInstance | null>();
      expectTypeOf(applyMixin(el, someName, { a: 1 })).toEqualTypeOf<MixinInstance<{ a: number }> | null>();
      expectTypeOf(applyMixin(el, 'not-in-the-map')).toEqualTypeOf<MixinInstance<JsonObject> | null>();
      expectTypeOf(mixinRegistry.get(el, 'grid-navigation')?.refresh).toEqualTypeOf<(() => void) | undefined>();
      expectTypeOf(mixinRegistry.get(el, someName)).toEqualTypeOf<MixinInstance | undefined>();
      // @ts-expect-error: not a tooltip option
      applyMixin(el, 'tooltip', { nope: true });
      // @ts-expect-error: listbox needs its options
      applyMixin(el, 'listbox');
      // Casts written for the old `unknown` extras still compile.
      const tip = applyMixin(el, 'tooltip');
      (tip?.setContent as ((s: string) => void) | undefined)?.('x');
      el.addEventListener('sortable:end', e => expectTypeOf(e.detail).toEqualTypeOf<SortDetail>());
      document.addEventListener('dropdown:change', e => expectTypeOf(e.detail.label).toEqualTypeOf<string>());
      expectTypeOf(tooltipMixin(el).options).toEqualTypeOf<TooltipOptions>();
    };
    expect(typeof checks).toBe('function');
  });

  it('registers mixins typed with their own options and instances, and ones typed the old way', () => {
    const reg = new MixinRegistry();
    reg.register('test-autosize', (element: HTMLElement, options: AutosizeOptions): AutosizeInstance => ({
      name: 'test-autosize', element, options, resize: vi.fn(), destroy: vi.fn(),
    }));
    reg.register('legacy', (element: HTMLElement, options: Record<string, string>): MixinInstance => ({ name: 'legacy', element, options, destroy: vi.fn() }));
    const el = document.createElement('textarea');
    reg.apply(el, 'test-autosize', { max: 2 })!.resize();
    expect(reg.get(el, 'test-autosize')!.options).toEqual({ max: 2 });
    expect(reg.apply(el, 'legacy')!.name).toBe('legacy');
  });
});
