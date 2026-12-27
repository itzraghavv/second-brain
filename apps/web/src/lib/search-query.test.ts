import { searchSchema } from "@sb/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasFilters,
  parseSearchQuery,
  searchHref,
  toSearchInput,
} from "./search-query";

const parse = (query: string) => parseSearchQuery(new URLSearchParams(query));

describe("the search page's address", () => {
  it("survives a round trip", () => {
    const query = {
      q: "c++ & rust",
      sources: ["web" as const, "note" as const],
      tags: ["databases", "to read"],
      from: "2026-01-01",
      to: "2026-02-28",
      opened: false,
      preset: "hybrid_rerank" as const,
      debug: true,
    };
    const href = searchHref(query);
    expect(parse(href.slice(href.indexOf("?")))).toEqual(query);
  });

  it("leaves out what isn't set", () => {
    expect(searchHref(parse(""))).toBe("/search");
    expect(hasFilters(parse("q=x&debug=1"))).toBe(false);
    expect(hasFilters(parse("q=x&opened=false"))).toBe(true);
  });

  it("ignores what it doesn't understand", () => {
    const query = parse(
      "q=+x+&sources=web&sources=web&sources=pdf&tags=&tags=Food&from=soon&to=2026-02-30&opened=maybe&preset=best",
    );
    expect(query).toEqual({
      ...parse("q=x&sources=web&tags=food"),
      from: undefined,
      to: undefined,
    });
  });

  it.each(["0202-01-01", "2026-13-01", "2026-00-10", "2026-04-31"])(
    "doesn't take %s for a day",
    (day) => expect(parse(`from=${day}`).from).toBeUndefined(),
  );
});

describe("what the API is asked", () => {
  beforeEach(() => vi.stubEnv("TZ", "Asia/Kolkata"));
  afterEach(() => vi.unstubAllEnvs());

  it("covers the first and the last day in full, in local time", () => {
    const input = toSearchInput(parse("q=x&from=2026-12-01&to=2026-12-31"));
    expect(input.from).toBe("2026-11-30T18:30:00.000Z");
    expect(input.to).toBe("2026-12-31T18:30:00.000Z");
  });

  it("is something the API accepts", () => {
    const input = toSearchInput(
      parse(
        "q=x&sources=x&tags=a&from=2026-12-01&opened=true&preset=hybrid_rerank&debug=1",
      ),
    );
    expect(searchSchema.parse(input)).toMatchObject({
      q: "x",
      sources: ["x"],
      tags: ["a"],
      opened: true,
      preset: "hybrid_rerank",
      debug: true,
    });
    expect(searchSchema.parse(toSearchInput(parse("q=x")))).toEqual({ q: "x" });
  });
});
