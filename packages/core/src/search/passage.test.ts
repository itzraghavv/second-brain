import { describe, expect, it } from "vitest";
import { findPassage, PASSAGE_LENGTH } from "./passage";

/** The highlighted parts, cut out of the passage. */
function marked(query: string, text: string): string[] {
  const passage = findPassage(query, text);
  return passage.highlights.map(([start, end]) =>
    passage.text.slice(start, end),
  );
}

const filler = "Nothing to see in this sentence. ".repeat(30);

describe("findPassage", () => {
  it("marks the query's words, whatever their case or ending", () => {
    expect(marked("Connection pools", "Pooling connections. A POOL!")).toEqual([
      "Pooling",
      "connections",
      "POOL",
    ]);
  });

  it.each([
    ["queries", "query"],
    ["caching", "caches"],
    ["running", "run"],
    ["indexes", "index"],
    ["databases", "database"],
    ["movie", "movies"],
    ["process", "processes"],
  ])("treats %s and %s as one word", (query, text) => {
    expect(marked(query, text)).toEqual([text]);
  });

  it("marks whole words only, and no filler words", () => {
    expect(marked("the art of war", "The start of the art of war")).toEqual([
      "art",
      "war",
    ]);
  });

  it("doesn't mark words the search excludes", () => {
    expect(
      marked('postgres -mysql -"big table"', "Postgres, MySQL, big table"),
    ).toEqual(["Postgres"]);
  });

  it("keeps a hyphenated word", () => {
    expect(marked("re-ranking", "Re-ranking")).toEqual(["Re", "ranking"]);
  });

  it("returns a short text whole", () => {
    expect(findPassage("other", "Short text.")).toEqual({
      text: "Short text.",
      highlights: [],
    });
  });

  it("starts at the beginning if no word matches", () => {
    const { text, highlights } = findPassage("zebra", filler);
    expect(text).toMatch(/^Nothing to see.*\w…$|^Nothing to see.*\.…$/);
    expect(highlights).toEqual([]);
  });

  it("cuts a long text around the place with the most query words", () => {
    const text = `${filler}Only pgbouncer here. ${filler}Use pgbouncer in transaction mode. ${filler}`;
    const passage = findPassage("pgbouncer transaction mode", text);
    expect(passage.text).toMatch(
      /^…\S.*Use pgbouncer in transaction mode.*\S…$/,
    );
    expect(passage.text.length).toBeLessThanOrEqual(PASSAGE_LENGTH + 2);
    expect(marked("pgbouncer transaction mode", text)).toEqual([
      "pgbouncer",
      "transaction",
      "mode",
    ]);
  });

  it("marks a match at the very end of a long text", () => {
    const passage = findPassage("zebra", `${filler}A zebra`);
    expect(passage.text.endsWith("A zebra")).toBe(true);
    expect(marked("zebra", `${filler}A zebra`)).toEqual(["zebra"]);
  });

  it("never cuts an emoji in half", () => {
    for (const lead of ["", "a"]) {
      const { text } = findPassage("zebra", lead + "😀".repeat(400));
      expect(text.isWellFormed()).toBe(true);
    }
  });
});
