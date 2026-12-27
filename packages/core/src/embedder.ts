import { ServiceError } from "./service-error";

/** Turns texts into vectors. Search and the worker only know this interface. */
export interface Embedder {
  /** Stored with each chunk, because vectors of different models can't be compared. */
  model: string;
  dims: number;
  /** One vector per text, in the same order. Throws an EmbeddingError. */
  embed(texts: string[]): Promise<number[][]>;
}

export class EmbeddingError extends ServiceError {
  override name = "EmbeddingError";
}
