/**
 * Floating UI in the browser's top layer.
 *
 * Where the Popover API is supported, the element becomes a `popover`, so it
 * renders above everything without z-index, and is never clipped by an
 * `overflow` ancestor (a scrolling table, a dialog, a card). Elsewhere it's a
 * fixed-position element, as before. Either way it's placed next to its
 * anchor by {@link placeFloating}, which flips it to stay on screen and
 * records the side it chose in `data-placement`.
 *
 * The element's `hidden` attribute always mirrors whether it's open, so
 * styles and code that check `hidden` keep working.
 *
 * @module mixins/popup
 */

import { placeFloating, type Placement } from './utils';
import { pushLayer } from '../utils/layers';

/** Options for {@link attachPopup}. */
export interface PopupOptions {
  /** What to place it next to: an element, or a rect (such as a pointer position). */
  anchor: () => Element | DOMRect;
  /** Preferred side of the anchor; it flips when there's no room. @default 'bottom' */
  placement?: Placement;
  /** Distance from the anchor, in px. @default 8 */
  gap?: number;
  /**
   * `manual` (the default) stays open until hidden; the caller handles
   * dismissal. `hint` is for tooltips: it never closes other popups.
   */
  mode?: 'manual' | 'hint';
  /** Make it at least as wide as the anchor (for lists under an input). @default false */
  matchWidth?: boolean;
  /** Keep it next to the anchor while the page scrolls or resizes. Default true. */
  follow?: boolean;
}

/** A popup created by {@link attachPopup}. */
export interface Popup {
  /** Open it next to its anchor (or re-place it if it's already open). */
  show(): void;
  /** Close it. */
  hide(): void;
  /** Whether it's open. */
  isOpen(): boolean;
  /** Place it again (after its content or anchor changed size). */
  reposition(): void;
  /** Hide it and remove the popover attribute and listeners. */
  destroy(): void;
}

/** Whether the browser supports the Popover API. */
export function supportsPopover(): boolean {
  return typeof HTMLElement !== 'undefined' && typeof (HTMLElement.prototype as { showPopover?: () => void }).showPopover === 'function';
}

let hintSupported: boolean | null = null;
function supportsHint(): boolean {
  if (hintSupported === null) {
    const probe = document.createElement('div');
    probe.setAttribute('popover', 'hint');
    hintSupported = probe.popover === 'hint';
  }
  return hintSupported;
}

/**
 * The element a popup should live in: inside an open modal `<dialog>` if the
 * anchor is in one (everything outside it is inert), otherwise `<body>`.
 */
export function popupHost(anchor: Element | null): HTMLElement {
  return anchor?.closest<HTMLElement>('dialog[open]') ?? document.body;
}

/** Turn `el` into a popup. It should already be in the document when shown. */
export function attachPopup(el: HTMLElement, options: PopupOptions): Popup {
  const { placement = 'bottom', gap = 8, mode = 'manual', matchWidth = false, follow = true } = options;
  const native = supportsPopover();
  let open = false;
  let frame = 0;
  let listeners: AbortController | null = null;
  let releaseLayer: (() => void) | null = null;

  el.classList.add('ar-popup');
  el.hidden = true;
  if (native) el.popover = mode === 'hint' && supportsHint() ? 'hint' : 'manual';
  // Hints can be light-dismissed by the browser: keep up when they are.
  const onToggle = (e: Event): void => {
    if ((e as Event & { newState?: string }).newState === 'closed' && open && !el.matches(':popover-open')) hide();
  };
  if (native) el.addEventListener('toggle', onToggle);

  function reposition(): void {
    if (!open) return;
    const anchor = options.anchor();
    const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
    // The UA stylesheet centers popovers with `inset: 0; margin: auto`.
    el.style.inset = 'auto';
    el.style.margin = '0';
    if (matchWidth) el.style.minWidth = `${rect.width}px`;
    placeFloating(el, rect, placement, gap);
  }

  const schedule = (): void => {
    if (frame) return;
    // Mark as scheduled before asking for the frame, in case it runs at once.
    frame = -1;
    const id = requestAnimationFrame(() => {
      frame = 0;
      reposition();
    });
    if (frame === -1) frame = id;
  };

  function showNative(): void {
    try {
      if (!el.matches(':popover-open')) el.showPopover();
    } catch {
      /* already open, or not in the document */
    }
  }

  function show(): void {
    if (open) {
      // The browser may have light-dismissed it (a hint, on a tap elsewhere).
      if (native && el.isConnected && !el.matches(':popover-open')) showNative();
      reposition();
      return;
    }
    open = true;
    el.hidden = false;
    // Hints (tooltips) aren't layers: Escape past them still reaches what's below.
    if (mode !== 'hint') releaseLayer = pushLayer(el, undefined, 'popup');
    if (native) {
      if (el.isConnected) showNative();
      // Shown before it's in the document (the cell editor adds its list after
      // opening it): show it as soon as the caller has inserted it.
      else queueMicrotask(() => {
        if (open && el.isConnected) {
          showNative();
          reposition();
        }
      });
    }
    reposition();
    if (follow) {
      listeners = new AbortController();
      window.addEventListener('scroll', schedule, { signal: listeners.signal, capture: true, passive: true });
      window.addEventListener('resize', schedule, { signal: listeners.signal });
    }
  }

  function hide(): void {
    if (!open) return;
    open = false;
    releaseLayer?.();
    releaseLayer = null;
    listeners?.abort();
    listeners = null;
    if (frame > 0) cancelAnimationFrame(frame);
    frame = 0;
    if (native) {
      try {
        el.hidePopover();
      } catch {
        /* not open */
      }
    }
    el.hidden = true;
  }

  return {
    show,
    hide,
    isOpen: () => open,
    reposition,
    destroy: () => {
      hide();
      el.removeEventListener('toggle', onToggle);
      if (native) el.removeAttribute('popover');
      el.classList.remove('ar-popup');
    },
  };
}
