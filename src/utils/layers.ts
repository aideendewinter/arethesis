/**
 * Layers: what's open on top of the page, in order, so Escape closes the
 * topmost thing and nothing else.
 *
 * Popups (menus, lists, the selection menu) and dialogs register themselves
 * while open; they close themselves on Escape. Register your own panels
 * (a settings sheet, a side drawer) with `pushLayer`, and Escape closes the
 * top one, before any `Escape` shortcut runs:
 *
 * ```ts
 * const release = pushLayer(sheet, () => closeSheet());
 * // …when the sheet closes by other means:
 * release();
 * ```
 *
 * @module utils/layers
 */

/** What a layer is: a popup or dialog (closes itself on Escape) or an app panel (closed on Escape by its `close` function). */
export type LayerKind = 'popup' | 'dialog' | 'app';

/** An open layer, as {@link topLayer} and {@link openLayers} report it. */
export interface Layer {
  /** The layer's element. A layer whose element has left the page is skipped; `null` always counts. */
  readonly element: Element | null;
  /** What kind of layer it is. */
  readonly kind: LayerKind;
  /** Close it (app layers; popups and dialogs close themselves). */
  readonly close?: () => void;
}

const stack: Layer[] = [];

// The layer on top when Escape went down, before anything closed in response.
const atKeydown = new WeakMap<Event, Layer | null>();
let listening = false;

const onCapture = (e: Event): void => {
  if ((e as KeyboardEvent).key === 'Escape') atKeydown.set(e, topLayer());
};

function onKeydown(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
  const layer = layerAtEscape(e);
  // Popups and dialogs close themselves; app layers are closed here.
  if (layer?.kind === 'app' && layer.close) {
    e.preventDefault();
    layer.close();
  }
}

function listen(on: boolean): void {
  if (on === listening || typeof document === 'undefined') return;
  listening = on;
  const method = on ? 'addEventListener' : 'removeEventListener';
  document[method]('keydown', onCapture, true);
  document[method]('keydown', onKeydown as EventListener);
}

/**
 * The layer that was on top when this Escape key went down (null if none).
 * @internal Used by the shortcut manager.
 */
export function layerAtEscape(e: Event): Layer | null {
  return atKeydown.has(e) ? atKeydown.get(e)! : topLayer();
}

/** Register an open layer; returns a function that removes it (call it when the layer closes). */
export function pushLayer(element: Element | null, close?: () => void, kind: LayerKind = 'app'): () => void {
  const layer: Layer = { element, close, kind };
  stack.push(layer);
  listen(true);
  return () => {
    const i = stack.lastIndexOf(layer);
    if (i >= 0) stack.splice(i, 1);
    if (!stack.length) listen(false);
  };
}

const visible = (layer: Layer): boolean => !layer.element || layer.element.isConnected;

/** The topmost open layer that's in the page, or null. */
export function topLayer(): Layer | null {
  for (let i = stack.length - 1; i >= 0; i--) if (visible(stack[i])) return stack[i];
  return null;
}

/** Every open layer that's in the page, bottom first. */
export function openLayers(): Layer[] {
  return stack.filter(visible);
}
