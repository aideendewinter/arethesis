/**
 * The value types the framework passes around when you don't name a more
 * specific one: what an API sends and receives (`JsonValue`), and what the
 * store holds and forms bind (`DataValue`, which adds dates and files).
 *
 * Every generic in the API defaults to one of these, so data you haven't
 * described still has a type you can narrow, and data you have described
 * (`store.get<Person>(…)`) keeps its own type.
 *
 * @module utils/values
 */

/** A JSON primitive. */
export type JsonPrimitive = string | number | boolean | null;

/** Any value JSON can represent. */
export type JsonValue = JsonPrimitive | JsonValue[] | JsonObject;

/** A JSON object. */
export interface JsonObject {
  [key: string]: JsonValue;
}

/**
 * A value in the store or a form: anything JSON can hold, plus `undefined`
 * (a missing field), dates (from a `transform` or a date input) and files
 * (from a file input).
 */
export type DataValue = JsonPrimitive | undefined | Date | Blob | DataValue[] | DataRecord;

/** An object in the store, or a form's data: field names to values. */
export interface DataRecord {
  [key: string]: DataValue;
}
