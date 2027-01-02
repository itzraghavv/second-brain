import { z } from "zod";
import { itemStatusSchema, sourceTypeSchema } from "./item";

// Requests and responses of the web API. The server checks requests with these, and
// ApiClient checks responses.

/** Longest URL we store. Postgres can't index much longer ones. */
export const MAX_URL_LENGTH = 2048;

/** Longest texts a save can have, in characters. */
export const MAX_LENGTH = {
  title: 500,
  author: 200,
  note: 10_000,
  selection: 50_000,
  capturedText: 500_000,
  tag: 50,
} as const;
export const MAX_TAGS = 20;

/** Drops null characters and broken emoji halves, which Postgres refuses to store. */
const textSchema = z
  .string()
  .transform((text) => text.replaceAll("\0", "").toWellFormed().trim());

/** Trims, and treats an empty text as not given. */
const optionalText = (max: number) =>
  textSchema
    .pipe(z.string().max(max))
    .transform((text) => text || undefined)
    .optional();

/** Lower case and without repeats, so a tag filter finds every match. */
const tagsSchema = z
  .array(textSchema.pipe(z.string().toLowerCase().min(1).max(MAX_LENGTH.tag)))
  .max(MAX_TAGS)
  .transform((tags) => [...new Set(tags)]);

const webUrlSchema = z
  .url({
    protocol: /^https?$/,
    error: "Enter a full web address, such as https://example.com.",
  })
  .max(MAX_URL_LENGTH, "That web address is too long to save.");

/** `POST /api/items`. A URL makes a link; a note without one is saved as a note. */
export const saveItemSchema = z
  .object({
    url: webUrlSchema.optional(),
    title: optionalText(MAX_LENGTH.title),
    author: optionalText(MAX_LENGTH.author),
    note: optionalText(MAX_LENGTH.note),
    selection: optionalText(MAX_LENGTH.selection),
    capturedText: optionalText(MAX_LENGTH.capturedText),
    tags: tagsSchema.default([]),
  })
  .refine((item) => item.url || item.note, {
    error: "Add a link or a note.",
  });
export type SaveItemInput = z.input<typeof saveItemSchema>;
export type SaveItem = z.output<typeof saveItemSchema>;

/** `PATCH /api/items/[id]`. Leaves out what doesn't change; null clears a field. */
export const updateItemSchema = z
  .object({
    title: textSchema.pipe(z.string().min(1).max(MAX_LENGTH.title)).nullable(),
    note: textSchema.pipe(z.string().min(1).max(MAX_LENGTH.note)).nullable(),
    tags: tagsSchema,
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    error: "Nothing to change.",
  });
export type UpdateItemInput = z.input<typeof updateItemSchema>;
export type UpdateItem = z.output<typeof updateItemSchema>;

/** Most bookmarks in one request. `importBookmarks` splits longer lists. */
export const MAX_IMPORT_BATCH = 500;

/** Shortens instead of refusing, because nobody can fix one bookmark among hundreds. */
const clippedText = (max: number) =>
  textSchema.transform((text) => text.slice(0, max).toWellFormed().trim());

const bookmarkSchema = z.object({
  // Any text: addresses that can't be saved are counted as skipped.
  url: textSchema,
  title: clippedText(500)
    .transform((title) => title || undefined)
    .optional(),
  tags: z
    .array(clippedText(50).pipe(z.string().toLowerCase()))
    .transform((tags) => [...new Set(tags)].filter(Boolean).slice(0, 20))
    .default([]),
  /** When it was bookmarked. Now, if left out. */
  savedAt: z.iso.datetime().optional(),
});
export type Bookmark = z.input<typeof bookmarkSchema>;

/** `POST /api/imports/bookmarks` */
export const importBookmarksSchema = z.object({
  bookmarks: z.array(bookmarkSchema).max(MAX_IMPORT_BATCH),
});
export type ImportBookmarksInput = z.input<typeof importBookmarksSchema>;
export type ImportBookmarks = z.output<typeof importBookmarksSchema>;

export const importResultSchema = z.object({
  added: z.number().int(),
  /** Pages saved before, or listed twice. The earlier save stays as it is. */
  alreadySaved: z.number().int(),
  /** Not web pages, or addresses too long to save. */
  skipped: z.number().int(),
});
export type ImportResult = z.infer<typeof importResultSchema>;

/** The query string of `GET /api/items`. */
export const listItemsSchema = z.object({
  source: sourceTypeSchema.optional(),
  status: itemStatusSchema.optional(),
  tag: z.string().trim().toLowerCase().min(1).optional(),
  opened: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ListItemsInput = z.input<typeof listItemsSchema>;
export type ListItems = z.output<typeof listItemsSchema>;

export const itemSchema = z.object({
  id: z.uuid(),
  source: sourceTypeSchema,
  status: itemStatusSchema,
  url: z.string().nullable(),
  title: z.string().nullable(),
  author: z.string().nullable(),
  site: z.string().nullable(),
  note: z.string().nullable(),
  selection: z.string().nullable(),
  tags: z.array(z.string()),
  error: z.string().nullable(),
  savedAt: z.string(),
  lastOpenedAt: z.string().nullable(),
});
export type Item = z.infer<typeof itemSchema>;

export const itemDetailSchema = itemSchema.extend({
  chunkCount: z.number().int(),
});
export type ItemDetail = z.infer<typeof itemDetailSchema>;

/** A save that is about the same thing as another one. */
export const relatedItemSchema = itemSchema.extend({
  /** 1 means the same direction in meaning; anything near 0 is unrelated. */
  similarity: z.number(),
});
export type RelatedItem = z.infer<typeof relatedItemSchema>;

/** The answer to `GET /api/items/[id]/related`, closest first. Can be empty. */
export const relatedItemsSchema = z.object({
  items: z.array(relatedItemSchema),
});
export type RelatedItems = z.infer<typeof relatedItemsSchema>;

export const saveItemResultSchema = z.object({
  item: itemSchema,
  /** True if the page was saved before. `item` is that earlier save. */
  duplicate: z.boolean(),
});
export type SaveItemResult = z.infer<typeof saveItemResultSchema>;

export const itemPageSchema = z.object({
  items: z.array(itemSchema),
  /** Pass as `cursor` to get the next page. Null on the last page. */
  nextCursor: z.string().nullable(),
});
export type ItemPage = z.infer<typeof itemPageSchema>;

/** The ways to search. `PRESETS` in `packages/core` says what each one does. */
export const searchPresetSchema = z.enum([
  "keyword",
  "vector",
  "hybrid",
  "hybrid_rerank",
  "hybrid_rerank_mmr",
]);
export type SearchPreset = z.infer<typeof searchPresetSchema>;

const searchTime = z.iso.datetime({ offset: true }).optional();

/** Which saves to search. One of the sources and one of the tags has to match. */
const searchFiltersSchema = z.object({
  sources: z.array(sourceTypeSchema).min(1).optional(),
  tags: z
    .array(z.string().trim().toLowerCase().min(1))
    .min(1)
    .max(MAX_TAGS)
    .optional(),
  /** Saved at or after this time. */
  from: searchTime,
  /** Saved before this time. */
  to: searchTime,
  opened: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});
export type SearchFilters = z.output<typeof searchFiltersSchema>;

/** The query string of `GET /api/search`. Lists repeat their name: `tags=a&tags=b`. */
export const searchSchema = searchFiltersSchema.extend({
  q: textSchema.pipe(
    z
      .string()
      .min(1, "Type something to search for.")
      .max(500, "That search is too long."),
  ),
  preset: searchPresetSchema.optional(),
  /** Adds the ranks behind each result. */
  debug: z
    .literal("1")
    .transform(() => true)
    .optional(),
});
export type SearchInput = z.input<typeof searchSchema>;
export type Search = z.output<typeof searchSchema>;

const passageSchema = z.object({
  text: z.string(),
  /** Where the query's words are in `text`, as start and end positions. */
  highlights: z.array(z.tuple([z.number().int(), z.number().int()])),
});
export type Passage = z.infer<typeof passageSchema>;

export const searchResultSchema = z.object({
  itemId: z.uuid(),
  title: z.string().nullable(),
  url: z.string().nullable(),
  /** Where a click should go: `url`, or the right moment of a video. Null for a note. */
  openUrl: z.string().nullable(),
  /** The second of the video that `openUrl` starts at. Null if it starts at the beginning. */
  moment: z.number().nullable(),
  site: z.string().nullable(),
  source: sourceTypeSchema,
  tags: z.array(z.string()),
  savedAt: z.string(),
  /** The part that matched. Null if the search was the save's address. */
  passage: passageSchema.nullable(),
  /** Which lists had this passage, or `url` if the search was the save's address. */
  matchedBy: z.array(z.enum(["keyword", "vector", "url"])),
  /**
   * The passage's place in each list, its score after merging them, and the re-ranker's score.
   * That one is null if the re-ranker didn't read the passage.
   */
  debug: z
    .object({
      keywordRank: z.number().int().nullable(),
      vectorRank: z.number().int().nullable(),
      score: z.number(),
      rerankScore: z.number().nullable(),
    })
    .nullable(),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

/** Milliseconds spent on each stage. */
const searchTimingsSchema = z.object({
  /** Turning the query into a vector. */
  embed: z.number(),
  /** Getting both lists from the database. */
  retrieve: z.number(),
  /** Having the best chunks re-ranked. */
  rerank: z.number(),
  /** Picking varied results, which includes getting the saves' vectors. */
  mmr: z.number(),
  /** Getting the saves behind the results. */
  load: z.number(),
  total: z.number(),
});
export type SearchTimings = z.infer<typeof searchTimingsSchema>;

export const searchResponseSchema = z.object({
  /** The search's row in the log, to note a click on. Null if it couldn't be logged. */
  searchId: z.uuid().nullable(),
  /** The preset that was used, which `notice` explains if it isn't the one asked for. */
  preset: searchPresetSchema,
  notice: z.string().nullable(),
  /** Best first, each save once. */
  results: z.array(searchResultSchema),
  timings: searchTimingsSchema,
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;

/** The answer to `POST /api/jobs/drain`: what became of the saves it processed. */
export interface DrainResult {
  ready: number;
  /** Had a temporary error and were queued again. */
  retry: number;
  failed: number;
  /** Turned out to be the same page as another save. */
  merged: number;
  /** Why the worker stopped early, if it did. */
  stopped?: string;
}

/** The answer to `GET /api/me`. */
export const meSchema = z.object({ id: z.uuid() });
export type Me = z.infer<typeof meSchema>;

/** An extension token: a prefix that is easy to recognise, then 32 random bytes. */
export const accessTokenSchema = z
  .string()
  .regex(/^sb_pat_[A-Za-z0-9_-]{43}$/, "That isn't a Second Brain token.");

/** `POST /api/tokens`. */
export const createTokenSchema = z.object({
  name: textSchema.pipe(
    z.string().min(1, "Give the token a name.").max(100, "Use a shorter name."),
  ),
});
export type CreateTokenInput = z.input<typeof createTokenSchema>;
export type CreateToken = z.output<typeof createTokenSchema>;

/** A token as listed in Settings. The token itself can't be read again. */
export const tokenInfoSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type TokenInfo = z.infer<typeof tokenInfoSchema>;

export const tokenListSchema = z.object({ tokens: z.array(tokenInfoSchema) });
export type TokenList = z.infer<typeof tokenListSchema>;

/** The answer to `POST /api/tokens`, and the only time the token is shown. */
export const createdTokenSchema = tokenInfoSchema.extend({
  token: accessTokenSchema,
});
export type CreatedToken = z.infer<typeof createdTokenSchema>;

export const errorCodeSchema = z.enum([
  "bad_request",
  /** Not signed in, or the token was revoked. */
  "unauthorized",
  /** Signed in with a token, on a route that only takes a browser session. */
  "forbidden",
  "not_found",
  "internal",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorResponseSchema = z.object({
  error: z.object({ code: errorCodeSchema, message: z.string() }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
