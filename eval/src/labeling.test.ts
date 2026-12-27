import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Candidate, evalFiles, type EvalFiles } from "./files";
import { labelPool } from "./labeling";
import { isUpToDate, reviewQueries } from "./publishing";
import { addQuery, setLabel } from "./queries";
import { plain } from "./terminal";

let root: string;
let files: EvalFiles;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "eval-"));
  files = evalFiles(root);
});
afterEach(() => rmSync(root, { recursive: true }));

/** Presses these keys, then Ctrl+C. */
function keys(pressed: string) {
  const left = [...pressed];
  return async () => left.shift() ?? null;
}
const print = vi.fn();
const open = vi.fn();
const label = (pressed: string) =>
  labelPool(files, { readKey: keys(pressed), print, open });
const review = (pressed: string) => reviewQueries(files, keys(pressed), print);

function candidate(queryId: string, page: string): Candidate {
  const url = `https://example.com/${page}`;
  return {
    query_id: queryId,
    canonical_url: url,
    name: page,
    site: "example.com",
    url,
    passage: null,
  };
}
const grades = () =>
  Object.fromEntries(
    files.working.labels
      .read()
      .map((l) => [
        l.canonical_url.replace("https://example.com/", ""),
        l.grade,
      ]),
  );

describe("the files", () => {
  it("numbers queries, and adds each only once", () => {
    expect(addQuery(files, "rag evaluation", "topic").id).toBe("q001");
    expect(addQuery(files, "pooling", "lookup").id).toBe("q002");
    expect(addQuery(files, "RAG evaluation", "vague").id).toBe("q001");
    expect(files.working.queries.read()).toHaveLength(2);
  });

  it("names the line that is wrong", () => {
    addQuery(files, "one", "topic");
    const { path } = files.working.queries;
    writeFileSync(path, readFileSync(path, "utf8") + '{"id":"q002"}\n');
    expect(() => files.working.queries.read()).toThrow(/Line 2/);
  });

  it("reads files with Windows line ends", () => {
    addQuery(files, "one", "topic");
    const { path } = files.working.queries;
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("\n", "\r\n"));
    expect(files.working.queries.read()).toHaveLength(1);
  });
});

describe("labeling", () => {
  beforeEach(() => {
    addQuery(files, "pooling", "lookup");
    files.pool.write(["a", "b", "c"].map((page) => candidate("q001", page)));
  });

  it("saves each answer at once, and goes on where it stopped", async () => {
    await label("3x0");
    expect(grades()).toEqual({ a: 3, b: 0 });
    await label("1");
    expect(grades()).toEqual({ a: 3, b: 0, c: 1 });
  });

  it("can skip, open and go back to correct an answer", async () => {
    await label("o3b2s1");
    expect(open).toHaveBeenCalledWith("https://example.com/a");
    expect(grades()).toEqual({ a: 2, c: 1 });
  });
});

describe("publishing", () => {
  beforeEach(() => {
    addQuery(files, "public query", "lookup");
    addQuery(files, "secret query", "lookup");
    addQuery(files, "no answer yet", "topic");
    setLabel(files, "q001", "https://example.com/good", 3);
    setLabel(files, "q001", "https://example.com/bad", 0);
    setLabel(files, "q002", "https://bank.example/me", 3);
    setLabel(files, "q003", "https://example.com/related", 1);
  });
  const published = () =>
    Object.values(files.published)
      .map(({ path }) => readFileSync(path, "utf8"))
      .join("");

  it("writes only what was allowed, and no irrelevant pages", async () => {
    await review("yn");
    expect(published()).toBe(
      '{"id":"q001","query":"public query","kind":"lookup"}\n' +
        '{"query_id":"q001","canonical_url":"https://example.com/good","grade":3}\n',
    );
    expect(isUpToDate(files)).toBe(true);
  });

  it("publishes nothing that wasn't decided", async () => {
    await review("");
    expect(published()).toBe("");
    expect(isUpToDate(files)).toBe(false);
  });

  it("asks again when a query gets another answer", async () => {
    await review("yn");
    setLabel(files, "q001", "https://example.com/private", 2);
    expect(isUpToDate(files)).toBe(false);
    await review("");
    expect(published()).toBe("");
    await review("y");
    expect(published()).toContain("https://example.com/private");
  });

  it("doesn't ask again for a changed grade, but wants it published", async () => {
    await review("yn");
    setLabel(files, "q001", "https://example.com/good", 2);
    expect(isUpToDate(files)).toBe(false);
    await review("");
    expect(isUpToDate(files)).toBe(true);
  });
});

it("prints page text without codes that control the terminal", () => {
  expect(plain("a\u001b[2Jb\n\tc\u202e")).toBe("a [2Jb c");
});
