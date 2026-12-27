import {
  type SearchInput,
  type SearchPreset,
  searchPresetSchema,
  sourceTypeSchema,
  type SourceType,
} from "@sb/shared";

/** A search as the address of the search page holds it. */
export interface SearchQuery {
  q: string;
  sources: SourceType[];
  tags: string[];
  /** First and last day, such as "2026-12-27", in the reader's time zone. */
  from?: string;
  to?: string;
  opened?: boolean;
  /** Only set by hand in the address. The app has a default. */
  preset?: SearchPreset;
  debug: boolean;
}

/** The changes that remove every filter. */
export const NO_FILTERS = {
  sources: [],
  tags: [],
  from: undefined,
  to: undefined,
  opened: undefined,
} satisfies Partial<SearchQuery>;

/** Reads the address. Anything it doesn't understand is left out. */
export function parseSearchQuery(params: URLSearchParams): SearchQuery {
  const day = (name: string) => {
    const value = params.get(name) ?? "";
    return parseDay(value) ? value : undefined;
  };
  const opened = params.get("opened");
  return {
    q: params.get("q")?.trim() ?? "",
    sources: unique(params.getAll("sources")).flatMap(
      (source) => sourceTypeSchema.safeParse(source).data ?? [],
    ),
    tags: unique(params.getAll("tags").map(normalizeTag)).filter(Boolean),
    from: day("from"),
    to: day("to"),
    opened: opened === "true" ? true : opened === "false" ? false : undefined,
    preset: searchPresetSchema.safeParse(params.get("preset")).data,
    debug: params.get("debug") === "1",
  };
}

export function searchHref(query: Partial<SearchQuery>): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const source of query.sources ?? []) params.append("sources", source);
  for (const tag of query.tags ?? []) params.append("tags", tag);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.opened !== undefined) params.set("opened", String(query.opened));
  if (query.preset) params.set("preset", query.preset);
  if (query.debug) params.set("debug", "1");
  return params.size > 0 ? `/search?${params}` : "/search";
}

/** What to ask the API. Runs in the browser, which knows when the reader's days begin. */
export function toSearchInput(query: SearchQuery): SearchInput {
  const { q, sources, tags, from, to, opened, preset, debug } = query;
  return {
    q,
    sources: sources.length > 0 ? sources : undefined,
    tags: tags.length > 0 ? tags : undefined,
    from: from && parseDay(from)?.toISOString(),
    // The API stops before this time, so ask for the start of the day after.
    to: to && parseDay(to, 1)?.toISOString(),
    opened: opened === undefined ? undefined : opened ? "true" : "false",
    preset,
    debug: debug ? "1" : undefined,
  };
}

export function hasFilters(query: SearchQuery): boolean {
  const { sources, tags, from, to, opened } = query;
  return Boolean(
    sources.length || tags.length || from || to || opened !== undefined,
  );
}

/** Tags are stored in lower case. */
export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

/**
 * Midnight at the start of a day, or of a later one. Undefined if there is no such day. Years
 * before 1000 are ones that are still being typed.
 */
function parseDay(text: string, daysLater = 0): Date | undefined {
  const match = /^([1-9]\d{3})-(\d\d)-(\d\d)$/.exec(text);
  if (!match) return undefined;
  const [year, month, day] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  // The 31st of a shorter month would become the next month's first days.
  if (new Date(year, month - 1, day).getDate() !== day) return undefined;
  if (month < 1 || month > 12) return undefined;
  return new Date(year, month - 1, day + daysLater);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
