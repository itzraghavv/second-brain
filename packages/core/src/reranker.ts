import { ServiceError } from "./service-error";

/** Reads a query together with each text, and says how well the text answers it. */
export interface Reranker {
  model: string;
  /** One score per text, in the same order. Higher is better. Throws a RerankError. */
  rerank(query: string, texts: string[]): Promise<number[]>;
}

export class RerankError extends ServiceError {
  override name = "RerankError";
}
