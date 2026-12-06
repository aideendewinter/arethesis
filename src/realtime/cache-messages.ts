/**
 * Applies `invalidate`, `delete` and `upsert` messages to the store, for SSE
 * and Azure Web PubSub alike.
 *
 * @module realtime/cache-messages
 * @internal
 */

import type { ObjectStore } from '../data/object-store';
import type { ListViewRegistry } from '../data/list-view-registry';
import type { JsonObject, JsonValue } from '../utils/values';

/** Whether a JSON value is an object (not an array or null). */
export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isId = (value: JsonValue | undefined): value is string | number => typeof value === 'string' || typeof value === 'number';

/**
 * Apply one cache message. `action` is `invalidate`, `delete` or `upsert`;
 * anything else, or a payload without a string `type`, changes nothing.
 */
export function applyCacheMessage(
  store: ObjectStore,
  listViews: ListViewRegistry | null,
  action: string,
  payload: JsonValue,
  source: string,
): void {
  if (!isJsonObject(payload)) return;
  const { type, id, ids, data } = payload;
  if (typeof type !== 'string' || !type) return;
  switch (action) {
    case 'invalidate': {
      const targets = Array.isArray(ids) ? ids.filter(isId) : isId(id) ? [id] : null;
      if (targets) store.batch(() => targets.forEach(target => store.invalidate(type, target)));
      else store.invalidateByType(type);
      listViews?.invalidateByType(type);
      break;
    }
    case 'delete':
      if (!isId(id)) return;
      listViews?.removeFromAll(type, String(id));
      store.delete(type, id);
      break;
    case 'upsert': {
      if (!isJsonObject(data)) return;
      const objectId = isId(id) ? id : store.getId(type, data);
      if (objectId !== undefined) store.upsert(type, objectId, data, { source });
      break;
    }
  }
}
