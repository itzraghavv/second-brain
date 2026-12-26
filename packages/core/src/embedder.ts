/** Turns texts into vectors. Search and the worker only know this interface. */
export interface Embedder {
  /** Stored with each chunk, because vectors of different models can't be compared. */
  model: string;
  dims: number;
  /** One vector per text, in the same order. Throws an EmbeddingError. */
  embed(texts: string[]): Promise<number[][]>;
}

/**
 * Who has to act on a failure:
 * - `temporary`: nobody. Try again later.
 * - `setup`: the owner. The key, its access or its budget is the problem, so every
 *   text would fail. It says nothing about the save being processed.
 * - `input`: nobody can. This text will never work.
 */
export type EmbeddingErrorKind = "temporary" | "setup" | "input";

export class EmbeddingError extends Error {
  override name = "EmbeddingError";
  readonly kind: EmbeddingErrorKind;
  /** How long the service asked to wait, if it said so. */
  readonly retryAfterMs: number | undefined;

  constructor(
    kind: EmbeddingErrorKind,
    message: string,
    options: { retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.kind = kind;
    this.retryAfterMs = options.retryAfterMs;
  }
}
