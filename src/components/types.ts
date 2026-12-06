/**
 * Component types.
 *
 * @module components/types
 */

import type { ObjectRef, ListView, StoredObject } from '../data/types';
import type { DataValue } from '../utils/values';

/**
 * A component's state, mirrored to its `data-state` attribute. `empty` is used
 * by list bindings with no items.
 */
export type ComponentState = 'idle' | 'loading' | 'loaded' | 'empty' | 'error';

/** Options for `defineComponent`. */
export interface DefineComponentOptions {
  /** Custom element name (must contain a hyphen). */
  tag: string;
  /** URL of an HTML file with one or more `<template id="...">` elements. */
  template?: string;
  /** Inline HTML (same format as a template file). Takes precedence over `template`. */
  html?: string;
  /** Template id for the main state. @default 'main' */
  templateId?: string;
}

/** What `defineComponent` stores on the class; read it with `getComponentMetadata`. */
export interface ComponentMetadata extends DefineComponentOptions {
  /** Cache key used by the template loader. */
  templateKey?: string;
}

/** Detail of the `data-change` event a component emits after writing a two-way edit to the store. */
export interface DataChangeDetail {
  /** The object's type. */
  type: string;
  /** The object's id. */
  id: string;
  /** The field's data path. */
  field: string;
  /** The new value. */
  value: DataValue;
}

/** What a component can bind to. */
export type BindSource = ObjectRef | ListView;

/** Async function that produces data, used with `fetchData()`. */
export type DataFetcher<T> = () => Promise<T>;

export type { StoredObject };
