import type { z } from "zod";
import {
  createdTokenSchema,
  errorResponseSchema,
  importResultSchema,
  itemDetailSchema,
  itemPageSchema,
  itemSchema,
  relatedItemsSchema,
  saveItemResultSchema,
  tokenListSchema,
  type CreatedToken,
  type CreateTokenInput,
  type ErrorCode,
  type ImportBookmarksInput,
  type ImportResult,
  type Item,
  type ItemDetail,
  type ItemPage,
  type ListItemsInput,
  type RelatedItems,
  type SaveItemInput,
  type SaveItemResult,
  type TokenList,
  type UpdateItemInput,
} from "./api";

/** The API said no. `message` is fit to show to the user. */
export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;
  readonly code: ErrorCode;

  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ApiClientOptions {
  /** The app's address, such as "https://example.com". Empty on the app's own pages. */
  baseUrl?: string;
  /** An extension token. The app's own pages use the session cookie instead. */
  token?: string;
  fetch?: typeof fetch;
}

/** Typed access to the web API, for the web app and the extension. */
export class ApiClient {
  readonly #baseUrl: string;
  readonly #token: string | undefined;
  readonly #fetch: typeof fetch;

  constructor(options: ApiClientOptions = {}) {
    this.#baseUrl = options.baseUrl ?? "";
    this.#token = options.token;
    // Browsers refuse to run fetch as a method of another object.
    this.#fetch = options.fetch ?? ((...args) => fetch(...args));
  }

  saveItem(input: SaveItemInput): Promise<SaveItemResult> {
    return this.#send("POST", "/api/items", saveItemResultSchema, input);
  }

  listItems(query: ListItemsInput = {}): Promise<ItemPage> {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) params.set(name, String(value));
    }
    const search = params.size > 0 ? `?${params}` : "";
    return this.#send("GET", `/api/items${search}`, itemPageSchema);
  }

  getItem(id: string): Promise<ItemDetail> {
    return this.#send("GET", itemPath(id), itemDetailSchema);
  }

  /** The closest other saves. Empty until the save has been processed. */
  getRelatedItems(id: string): Promise<RelatedItems> {
    return this.#send("GET", `${itemPath(id)}/related`, relatedItemsSchema);
  }

  updateItem(id: string, changes: UpdateItemInput): Promise<Item> {
    return this.#send("PATCH", itemPath(id), itemSchema, changes);
  }

  /** Queues a failed save again. */
  retryItem(id: string): Promise<Item> {
    return this.#send("POST", `${itemPath(id)}/retry`, itemSchema);
  }

  async deleteItem(id: string): Promise<void> {
    await this.#request("DELETE", itemPath(id));
  }

  listTokens(): Promise<TokenList> {
    return this.#send("GET", "/api/tokens", tokenListSchema);
  }

  createToken(input: CreateTokenInput): Promise<CreatedToken> {
    return this.#send("POST", "/api/tokens", createdTokenSchema, input);
  }

  async revokeToken(id: string): Promise<void> {
    await this.#request("DELETE", `/api/tokens/${encodeURIComponent(id)}`);
  }

  /** Sends one batch. For a whole list, use the function `importBookmarks`. */
  importBatch(input: ImportBookmarksInput): Promise<ImportResult> {
    return this.#send(
      "POST",
      "/api/imports/bookmarks",
      importResultSchema,
      input,
    );
  }

  async #send<T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Promise<T> {
    const response = await this.#request(method, path, body);
    return schema.parse(await response.json());
  }

  async #request(method: string, path: string, body?: unknown) {
    const headers: Record<string, string> = {};
    if (this.#token) headers["authorization"] = `Bearer ${this.#token}`;
    if (body !== undefined) headers["content-type"] = "application/json";

    const response = await this.#fetch(this.#baseUrl + path, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    if (response.ok) return response;

    const parsed = errorResponseSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (parsed.success) {
      const { code, message } = parsed.data.error;
      throw new ApiError(response.status, code, message);
    }
    throw new ApiError(
      response.status,
      "internal",
      "The server had a problem. Try again.",
    );
  }
}

function itemPath(id: string) {
  return `/api/items/${encodeURIComponent(id)}`;
}
