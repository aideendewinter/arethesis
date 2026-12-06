/**
 * Event details and error reports carry an `Error`: anything else that was
 * thrown or rejected is wrapped in one.
 *
 * @module utils/errors
 * @internal
 */

/** `error` itself if it's an `Error`; otherwise an `Error` with its text as the message and the original value as `cause`. */
export function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}
