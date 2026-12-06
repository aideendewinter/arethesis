/**
 * Data layer types: the ObjectStore, ListViews and persistence.
 *
 * @module data/types
 */

import type { DataRecord } from '../utils/values';
import type { Params } from '../http/types';

/**
 * Freshness of a stored object.
 * - `fresh`: recently fetched or written
 * - `stale`: invalidated or past its TTL; should be refetched
 * - `updating`: a refetch is in flight
 * - `error`: the last refetch failed
 */
export type ObjectStatus = 'fresh' | 'stale' | 'updating' | 'error';

/** Context passed to custom merge functions. */
export interface MergeContext {
  /** Where the incoming data came from (`'api'`, `'sse'`, `'optimistic'`, ...). */
  source: string;
  /** Version of the object currently in the store. */
  existingVersion: number;
  /** Object type. */
  type: string;
  /** Object id. */
  id: string;
}

/**
 * Custom merge function: combine the stored data with incoming data and
 * return the new data. `T` is the type's data shape.
 */
export type MergeFunction<T = DataRecord> = (existing: T, incoming: T, context: MergeContext) => T;

/**
 * How incoming data combines with what is already stored.
 * - `replace`: incoming wins entirely
 * - `shallow`: `{ ...existing, ...incoming }` (default)
 * - `deep`: recursive merge of plain objects; arrays replace
 */
export type MergeStrategy = 'replace' | 'shallow' | 'deep' | MergeFunction;

/** An object in the store, wrapped with metadata. */
export interface StoredObject<T = DataRecord> {
  /** Object id, always a string. */
  id: string;
  /** Type name, e.g. `'Person'`. */
  type: string;
  /** The object's data. */
  data: T;
  /** Incremented on every write. */
  version: number;
  /** Milliseconds since epoch of the last write. */
  lastUpdated: number;
  /** Every source that has contributed data (`'api'`, `'sse'`, `'indexeddb'`, ...). */
  sources: Set<string>;
  /** Freshness: `fresh`, `stale`, `updating` or `error`. */
  status: ObjectStatus;
}

/** Per-type configuration, registered with `defineType()` or `store.registerType()`. */
export interface TypeConfig {
  /** Type name, e.g. `'Person'`. */
  name: string;
  /** Field holding the unique id. @default 'id' */
  idField?: string;
  /** Default merge strategy. @default 'shallow' */
  defaultMerge?: MergeStrategy;
  /** Milliseconds after which an object is considered stale. */
  ttl?: number;
  /** Persist objects of this type to IndexedDB. @default true */
  persist?: boolean;
  /**
   * Field used for conflict detection (a number or ISO timestamp, e.g. `'updatedAt'`).
   * Incoming data with an older value than the stored object is ignored.
   */
  versionField?: string;
  /**
   * Name of a registered endpoint that fetches one object by `:id`.
   * Used to refetch automatically when a bound object is invalidated.
   */
  endpoint?: string;
}

/** Options for `store.upsert()`. */
export interface UpsertOptions {
  /** Override the type's merge strategy. */
  merge?: MergeStrategy;
  /** Source tag. @default 'api' */
  source?: string;
  /** Skip subscriber notifications. */
  silent?: boolean;
  /** Write even if `versionField` says the incoming data is older. */
  force?: boolean;
}

/** Store change event. */
export type SubscriptionEvent = 'update' | 'delete' | 'invalidate';

/** Store subscriber. `obj` is `null` for deletes. */
export type Subscriber<T = DataRecord> = (obj: StoredObject<T> | null, event: SubscriptionEvent) => void;

/** Reference to a single stored object. */
export interface ObjectRef {
  /** Type name. */
  type: string;
  /** Object id. */
  id: string | number;
}

/** Sort criterion for a ListView. */
export interface SortConfig {
  /** Field to sort by. */
  field: string;
  /** Sort direction. */
  direction: 'asc' | 'desc';
}

/** ListView lifecycle state. */
export type ListViewStatus = 'idle' | 'loading' | 'loaded' | 'loading-more' | 'error' | 'stale';

/**
 * A list view's filters: query parameter names to values. Same as the HTTP
 * client's `Params`: strings, numbers, booleans, dates, `null`, `undefined`
 * (left out) and arrays of primitives.
 */
export type ListFilters = Params;

/** Configuration for `listViews.getOrCreate()`. */
export interface ListViewConfig {
  /** Explicit id. Defaults to a deterministic id computed from the config. */
  id?: string;
  /** Object type of the items. */
  type: string;
  /** Name of the registered list endpoint that loads pages. */
  endpoint?: string;
  /** Filters sent to the endpoint as query parameters. */
  filters?: ListFilters;
  /** Sort order, sent as `sort=field:dir,field2:dir`. */
  sort?: SortConfig[];
  /** Items per page. @default 50 */
  pageSize?: number;
}

/** A thin, ordered view over a list endpoint: ids plus pagination state. */
export interface ListView {
  /** The view id: `config.id`, or a deterministic id computed from the config. */
  readonly id: string;
  /** Object type of the items. */
  type: string;
  /** Name of the list endpoint that loads pages. */
  endpoint?: string;
  /** Filters sent as query parameters. */
  filters: ListFilters;
  /** Sort order. */
  sort: SortConfig[];
  /** Items per page, sent as the endpoint's limit parameter. */
  pageSize: number;
  /** Ordered ids of objects in the store. */
  ids: string[];
  /** Cursor for the next page, or `null` if there is none or nothing has loaded. */
  nextCursor: string | null;
  /** Total number of items, if the server reports it. */
  totalCount?: number;
  /** Whether another page can be loaded. `true` until the first page says otherwise. */
  hasMore: boolean;
  /** Lifecycle state. */
  status: ListViewStatus;
  /** The last load error, while `status` is `'error'`. */
  error?: Error;
  /** When the first page was last loaded. */
  lastFetched?: number;
}

/** Pagination details extracted from a list response. */
export interface PageInfo {
  /** Cursor for the next page. */
  nextCursor?: string | null;
  /** Whether there is another page. Defaults to `nextCursor !== null`. */
  hasMore?: boolean;
  /** Total number of items, if known. */
  totalCount?: number;
}

/** Called with the view whenever its ids, status or pagination change. */
export type ListViewSubscriber = (view: ListView) => void;

/** Function that fetches a page for a ListView. The `Arethesis` constructor installs one that calls the view's endpoint. */
export type ListViewLoader = (
  view: ListView,
  options: { append: boolean; signal?: AbortSignal }
) => Promise<{
  /** Ids of the loaded page, in order. */
  ids: string[];
  /** Pagination details for the page. */
  page: PageInfo;
}>;
