/**
 * The lean core: store, list views, HTTP, components, binding and utilities,
 * with nothing registered globally. Add what you use:
 *
 * ```ts
 * import { getArethesis, Component, defineComponent } from 'arethesis/core';
 * import { registerBuiltInMixins } from 'arethesis/mixins'; // for data-mixin
 * import 'arethesis/realtime';                                // for sse/websocket
 * import 'arethesis/collab';                                  // for app.collab
 * ```
 *
 * For the `sse`, `websocket` and `azurePubSub` options, add
 * `import 'arethesis/realtime'`.
 *
 * @module arethesis/core
 */

export { Arethesis, getArethesis, defineType, defineEndpoint, VERSION } from './arethesis';
export type { ArethesisEvents } from './arethesis';
export type { ArethesisConfig } from './types';

// Data
export { ObjectStore } from '../data/object-store';
export type { PersistenceHooks, ResolvedTypeConfig } from '../data/object-store';
export { ListViewRegistry } from '../data/list-view-registry';
export { OptimisticUpdateManager } from '../data/optimistic-updates';
export type { OptimisticEvent, OptimisticEvents, OptimisticKind, CreateOptions } from '../data/optimistic-updates';
export { PersistenceManager } from '../data/persistence-manager';
export type { PersistenceOptions } from '../data/persistence-manager';
export type * from '../data/types';

// HTTP
export { HttpClient } from '../http/http-client';
export { HttpError } from '../http/http-error';
export type { HttpErrorKind, HttpErrorDetails } from '../http/http-error';
export { AuthManager } from '../http/auth-manager';
export type { AuthEvents } from '../http/auth-manager';
export type * from '../http/types';

// Components
export { Component } from '../components/component';
export { defineComponent, getComponentMetadata, COMPONENT_METADATA } from '../components/decorators';
export { FormAssociatedComponent } from '../components/form-associated';
export { TemplateLoader, templateLoader } from '../components/template-loader';
export type * from '../components/types';

// Binding & validation
export { DataBinder, formatRelative, RelativeTimeTicker, relativeTimes, isFormAssociated } from '../binding/data-binder';
export type { BindingHandle, FormValueElement } from '../binding/data-binder';
export { ValidationEngine } from '../binding/validation-engine';
export type * from '../binding/types';

// Mixin registry and plugin manager (nothing registered)
export * from '../mixins/registry';
export type * from '../mixins/types';
export { PluginManager, registerBuiltInPlugin } from '../plugins/plugin-manager';
export type * from '../plugins/types';

// Utilities
export { sanitizeHtml, htmlToText, DEFAULT_TAGS, DEFAULT_ATTRIBUTES } from '../utils/sanitize';
export type { SanitizeOptions, SanitizePreset, UrlPolicy } from '../utils/sanitize';
export { sanitizeUrl } from '../utils/url';
export { html, unsafeHtml, escapeHtml, setHtml, isSafeHtml } from '../utils/html';
export type { SafeHtml, HtmlValue } from '../utils/html';
export { safeStorage, watchStorage } from '../utils/storage';
export type { SafeStorage, StorageKind } from '../utils/storage';
export { definePrefs } from '../utils/prefs';
export { highlighter, supportsHighlights } from '../utils/highlight';
export type { Highlighter, HighlighterOptions } from '../utils/highlight';
export { textRange, textOf, textOffset, wordRanges, findRanges, caretAt, rangeAtPoint } from '../utils/text-ranges';
export type { WordRangeOptions, FindOptions } from '../utils/text-ranges';
export { shortcuts, shortcutList, shortcutKeys, formatShortcut, renderShortcutHelp, shortcutSource, isApplePlatform } from '../utils/shortcuts';
export type { ShortcutBinding, ShortcutMap, ShortcutOptions, ShortcutInfo, ShortcutPaletteSource } from '../utils/shortcuts';
export { pushLayer, topLayer, openLayers } from '../utils/layers';
export type { Layer, LayerKind } from '../utils/layers';
export type { Prefs, PrefsOptions, PrefsSchema } from '../utils/prefs';
export { fuzzyMatch, fuzzyFilter, highlightMatch } from '../utils/fuzzy';
export { computeWindow } from '../utils/virtual-window';
export type { WindowInput, WindowRange } from '../utils/virtual-window';
export type { FuzzyMatch } from '../utils/fuzzy';
export { poll } from '../utils/poll';
export type { Poller, PollOptions } from '../utils/poll';
export { diffText } from '../utils/diff';
export type { DiffGranularity, DiffOptions, DiffPart } from '../utils/diff';
export { parseDate, formatDatePattern, toDateInputValue, toDateTimeInputValue } from '../utils/dates';
export { getPath, setPath, deepMerge, deepEqual } from '../utils/path';
export type { JsonPrimitive, JsonValue, JsonObject, DataValue, DataRecord } from '../utils/values';
export { Emitter } from '../utils/emitter';
export type { Listener } from '../utils/emitter';
