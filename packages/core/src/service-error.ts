/**
 * Who has to act when a paid service fails:
 * - `temporary`: nobody. Try again later.
 * - `setup`: the owner. The key, its access or its budget is the problem, so every
 *   request would fail. It says nothing about the text that was sent.
 * - `input`: nobody can. This text will never work.
 */
export type ServiceErrorKind = "temporary" | "setup" | "input";

/** A failed call to a paid service. Each service has its own subclass. */
export class ServiceError extends Error {
  override name = "ServiceError";
  readonly kind: ServiceErrorKind;
  /** How long the service asked to wait, if it said so. */
  readonly retryAfterMs: number | undefined;

  constructor(
    kind: ServiceErrorKind,
    message: string,
    options: { retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.kind = kind;
    this.retryAfterMs = options.retryAfterMs;
  }
}

/** Undefined if the text isn't JSON, such as the error page of a proxy. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** `Retry-After` is a number of seconds or a date. */
export function retryAfterMs(headers: Headers): number | undefined {
  const exact = headers.get("retry-after-ms");
  const value = headers.get("retry-after");
  const ms = exact
    ? Number(exact)
    : value
      ? /^[\d.]+$/.test(value)
        ? Number(value) * 1000
        : Date.parse(value) - Date.now()
      : NaN;
  return ms >= 0 ? ms : undefined;
}
