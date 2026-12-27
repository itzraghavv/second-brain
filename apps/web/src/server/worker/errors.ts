// What can go wrong with one save. The messages are shown to the user next to it.

/** After this many, temporary errors and crashes count as permanent. */
export const MAX_ATTEMPTS = 5;

/** Trying again won't help: the page is gone, or it isn't something we can read. */
export class PermanentError extends Error {
  override name = "PermanentError";
}

/** May work later: a timeout, a rate limit, a server that is down. */
export class TemporaryError extends Error {
  override name = "TemporaryError";
  /** How long the other side asked to wait, if it said so. */
  readonly retryAfterMs: number | undefined;

  constructor(
    message: string,
    options: { retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.retryAfterMs = options.retryAfterMs;
  }
}
