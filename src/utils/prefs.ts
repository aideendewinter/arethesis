/**
 * `definePrefs`: typed settings that survive reloads and follow other tabs.
 *
 * ```ts
 * const prefs = definePrefs({
 *   key: 'reader',
 *   version: 2,
 *   defaults: { fontSize: 18, hints: true, voice: '' },
 *   validate: { fontSize: v => v >= 10 && v <= 40 },
 *   migrate: (old, from) => (from < 2 ? { ...old, fontSize: old.size } : old),
 * });
 * prefs.get('fontSize');        // 18
 * prefs.set('fontSize', 20);
 * prefs.on('fontSize', size => document.body.style.fontSize = `${size}px`);
 * ```
 *
 * - Everything is one JSON entry, `{ v, data }`. Only values that differ
 *   from their default are stored, so changing a default reaches everyone
 *   who never changed it.
 * - A stored value of the wrong type (or one `validate` rejects) reads as
 *   the default, and unknown keys are dropped.
 * - When the stored version is older, `migrate` runs once and the result is
 *   saved.
 * - A change made in another tab updates this one and fires the listeners.
 * - Storage that throws (private windows, blocked cookies) falls back to
 *   memory.
 *
 * @module utils/prefs
 */

import { deepEqual } from './path';
import { safeStorage, watchStorage, type StorageKind } from './storage';
import type { JsonObject, JsonValue } from './values';

/**
 * The shape of a set of settings: every value is saved as JSON, so it must be
 * a JSON value (or `undefined`, for a setting with no default).
 */
export type PrefsSchema<D> = { [K in keyof D]: JsonValue | undefined };

/** Options for {@link definePrefs}. */
export interface PrefsOptions<D extends object> {
  /** The storage key. */
  key: string;
  /**
   * Every setting and its default. Values are saved as JSON, so each one must
   * be a JSON value (see {@link PrefsSchema}). A stored value must have the
   * same type as its default (arrays, plain objects, finite numbers, strings,
   * booleans).
   */
  defaults: D;
  /** Bump it when the shape changes, and handle the old shape in `migrate`. @default 1 */
  version?: number;
  /** Turn data stored under an older version into the current shape. */
  migrate?: (old: JsonObject, fromVersion: number) => JsonObject;
  /** Extra checks per key; a value that fails reads as the default. */
  validate?: { [K in keyof D]?: (value: D[K]) => boolean };
  /** Where to keep them: `'local'`, `'session'` or any `Storage` object. `'session'` doesn't follow other tabs. @default 'local' */
  storage?: StorageKind | Storage;
}

/** Typed, saved settings, returned by {@link definePrefs}. */
export interface Prefs<D extends object> {
  /** The current value of a setting (a copy, for objects and arrays). */
  get<K extends keyof D>(key: K): D[K];
  /** Change a setting and save it. Throws on an unknown key or an invalid value. */
  set<K extends keyof D>(key: K, value: D[K]): void;
  /** Set several at once (listeners fire once per changed key, then `'*'` once). */
  update(values: Partial<D>): void;
  /** Back to the default: one key, or all of them. */
  reset(key?: keyof D): void;
  /** Every value, defaults filled in. */
  all(): D;
  /** Listen to one key (`(value, previous)`) or to `'*'` (`(all)`). Returns a function that stops listening. */
  on<K extends keyof D>(key: K, listener: (value: D[K], previous: D[K]) => void): () => void;
  /** Listen to every change: called once per change with all values. */
  on(key: '*', listener: (all: D) => void): () => void;
  /** False when storage is unavailable and values only last for this page. */
  readonly persistent: boolean;
  /** Stop following other tabs and drop listeners. */
  destroy(): void;
}

const isJsonObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function sameType(value: JsonValue | undefined, fallback: JsonValue | undefined): boolean {
  if (fallback === null || fallback === undefined) return true;
  if (Array.isArray(fallback)) return Array.isArray(value);
  if (isJsonObject(fallback)) return isJsonObject(value);
  if (typeof fallback === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === typeof fallback;
}

const clone = <T>(value: T): T => (typeof value === 'object' && value !== null ? structuredClone(value) : value);

/**
 * Define typed settings that are saved in one storage entry, versioned,
 * validated on read and kept in sync between tabs.
 *
 * @param options - The storage key, defaults, version, migration and checks.
 * @returns The settings, read from storage (or the defaults).
 */
export function definePrefs<D extends object>(options: PrefsOptions<D>): Prefs<D> {
  // The values as stored: each one a JSON value (checked by `defaults`' type).
  type V = D & PrefsSchema<D>;
  const { key, version = 1, migrate } = options;
  const defaults = options.defaults as V;
  const validate: PrefsOptions<D>['validate'] & object = options.validate ?? {};
  const kind = options.storage ?? 'local';
  const storage = safeStorage(kind);
  const listeners = new Map<keyof D | '*', Set<(...args: never[]) => void>>();
  let values = read();

  function valid<K extends keyof D>(name: K, value: JsonValue | undefined): value is V[K] {
    if (!sameType(value, defaults[name])) return false;
    const check = validate[name] as ((v: D[K]) => boolean) | undefined;
    try {
      return !check || check(value as D[K]);
    } catch {
      return false;
    }
  }

  function parse(raw: string | null): { data: JsonObject; migrated: boolean } {
    if (!raw) return { data: {}, migrated: false };
    let parsed: JsonValue;
    try {
      parsed = JSON.parse(raw) as JsonValue;
    } catch {
      return { data: {}, migrated: false };
    }
    if (!isJsonObject(parsed) || !isJsonObject(parsed.data)) return { data: {}, migrated: false };
    const from = typeof parsed.v === 'number' ? parsed.v : 0;
    if (from >= version || !migrate) return { data: parsed.data, migrated: from < version };
    try {
      const data = migrate(parsed.data, from);
      return { data: isJsonObject(data) ? data : {}, migrated: true };
    } catch {
      return { data: {}, migrated: true };
    }
  }

  function read(): V {
    const { data, migrated } = parse(storage.get(key));
    const out = clone(defaults);
    for (const name of Object.keys(defaults) as Array<keyof D>) {
      if (Object.hasOwn(data, name) && valid(name, data[name as string])) out[name] = data[name as string] as V[keyof D];
    }
    if (migrated) write(out);
    return out;
  }

  function write(next: V): void {
    const data: JsonObject = {};
    for (const name of Object.keys(defaults) as Array<keyof D & string>) {
      const value = next[name];
      if (value !== undefined && !deepEqual(value, defaults[name])) data[name] = value;
    }
    storage.set(key, Object.keys(data).length ? JSON.stringify({ v: version, data }) : null);
  }

  function apply(next: V): void {
    const previous = values;
    values = next;
    let changed = false;
    for (const name of Object.keys(defaults) as Array<keyof D>) {
      if (deepEqual(previous[name], next[name])) continue;
      changed = true;
      for (const fn of listeners.get(name) ?? []) (fn as (v: V[keyof D], p: V[keyof D]) => void)(clone(next[name]), previous[name]);
    }
    if (changed) for (const fn of listeners.get('*') ?? []) (fn as (all: V) => void)(clone(next));
  }

  function commit(next: V): void {
    write(next);
    apply(next);
  }

  const stopWatching = kind === 'session' ? () => {} : watchStorage(key, () => apply(read()), kind);

  return {
    get persistent() {
      return storage.persistent;
    },
    get: name => clone(values[name]),
    set(name, value) {
      if (!Object.hasOwn(defaults, name)) throw new Error(`prefs "${key}": unknown key "${String(name)}"`);
      if (!valid(name, value as V[typeof name])) throw new TypeError(`prefs "${key}": invalid value for "${String(name)}"`);
      commit({ ...values, [name]: clone(value) });
    },
    update(partial) {
      const next = { ...values };
      for (const [name, value] of Object.entries(partial) as Array<[keyof D, V[keyof D]]>) {
        if (!Object.hasOwn(defaults, name)) throw new Error(`prefs "${key}": unknown key "${String(name)}"`);
        if (!valid(name, value)) throw new TypeError(`prefs "${key}": invalid value for "${String(name)}"`);
        next[name] = clone(value);
      }
      commit(next);
    },
    reset(name) {
      commit(name === undefined ? clone(defaults) : { ...values, [name]: clone(defaults[name]) });
    },
    all: () => clone(values),
    on(name: keyof D | '*', listener: (...args: never[]) => void) {
      let set = listeners.get(name);
      if (!set) listeners.set(name, (set = new Set()));
      set.add(listener);
      return () => set.delete(listener);
    },
    destroy() {
      stopWatching();
      listeners.clear();
    },
  } as Prefs<D>;
}
