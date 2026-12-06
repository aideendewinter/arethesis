/**
 * Safe object-path helpers.
 *
 * All helpers refuse to read or write through `__proto__`, `constructor`
 * or `prototype`, so data from a server can never reach `Object.prototype`.
 *
 * @module utils/path
 */

import type { DataValue } from './values';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Whether a key is unsafe to read/write via dynamic property access. */
export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key);
}

/** Whether a value is a plain object (not an array, Date, Map, etc.). */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Read a dotted path (`'a.b.0.c'`) from a value. An empty path returns the value itself.
 *
 * `T` is the type you expect at the path (it isn't checked); it defaults to
 * {@link DataValue}.
 */
export function getPath<T = DataValue>(obj: unknown, path: string | undefined): T | undefined {
  if (path === undefined || path === '') return obj as T;
  let current: unknown = obj;
  for (const part of path.split('.')) {
    if (current === null || current === undefined) return undefined;
    if (isForbiddenKey(part)) return undefined;
    if (typeof current !== 'object' && typeof current !== 'function') return undefined;
    if (!Object.prototype.hasOwnProperty.call(current, part)) return undefined;
    current = Reflect.get(current, part);
  }
  return current as T | undefined;
}

/**
 * Write a dotted path, creating intermediate plain objects. Returns false if the
 * path contains a forbidden segment.
 */
export function setPath<V = DataValue>(obj: object, path: string, value: V): boolean {
  const parts = path.split('.');
  if (parts.some(isForbiddenKey)) return false;
  let current: object = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    let next: object | null = Reflect.get(current, part);
    if (typeof next !== 'object' || next === null) {
      next = {};
      Reflect.set(current, part, next);
    }
    current = next;
  }
  Reflect.set(current, parts[parts.length - 1], value);
  return true;
}

/**
 * Recursively merge `source` into a copy of `target`. Plain objects merge; arrays
 * and other values replace. Forbidden keys are skipped. An undefined `source`
 * leaves `target` as it is.
 */
export function deepMerge<T, S = Partial<T>>(target: T, source: S): T {
  if (source === undefined) return target;
  if (!isPlainObject(target) || !isPlainObject(source)) {
    return source as T;
  }
  const result: Record<string, unknown> = { ...target };
  for (const key of Object.keys(source)) {
    if (isForbiddenKey(key)) continue;
    const incoming = source[key];
    const existing = result[key];
    result[key] = isPlainObject(existing) && isPlainObject(incoming)
      ? deepMerge(existing, incoming)
      : incoming;
  }
  return result as T;
}

/** Shallow copy without forbidden keys. */
export function safeAssign<T extends object>(target: T, source: unknown): T {
  if (!isPlainObject(source)) return target;
  for (const key of Object.keys(source)) {
    if (!isForbiddenKey(key)) Reflect.set(target, key, source[key]);
  }
  return target;
}

/**
 * Structural equality for JSON-like values: primitives, arrays, plain objects,
 * and Dates by time. Other objects (Maps, Files, class instances) are only
 * equal to themselves.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every(k => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
}

/** Stable JSON stringify (sorted keys) for deterministic ids. */
export function stableStringify(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys
    .filter(k => Reflect.get(value, k) !== undefined)
    .map(k => `${JSON.stringify(k)}:${stableStringify(Reflect.get(value, k))}`)
    .join(',')}}`;
}
