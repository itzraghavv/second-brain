import { describe, expect, it } from "vitest";
import {
  type Chunk,
  CHUNK_SIZE,
  chunkItem,
  embeddingText,
  MAX_CHUNKS,
} from "./chunker";
import { countTokens } from "./tokens";

/** Numbered sentences of 9 or so tokens, so that a test can see which ones a chunk has. */
function prose(from: number, to: number): string {
  const sentences: string[] = [];
  for (let n = from; n < to; n++) {
    sentences.push(`Sentence ${n} explains how a connection pool works.`);
  }
  return sentences.join(" ");
}

function paragraphs(count: number, sentences: number): string {
  return Array.from({ length: count }, (_, i) =>
    prose(i * sentences, (i + 1) * sentences),
  ).join("\n\n");
}

const sentenceNumbers = (chunk: Chunk) =>
  [...chunk.text.matchAll(/Sentence (\d+)/g)].map((match) => Number(match[1]));

/** The longest text that ends the first chunk and starts the second. */
function sharedText(first: Chunk, second: Chunk): string {
  for (let length = second.text.length; length > 0; length--) {
    const start = second.text.slice(0, length);
    if (first.text.endsWith(start)) return start;
  }
  return "";
}

function chunksOf(text: string): Chunk[] {
  return chunkItem({ text }).chunks;
}

describe("chunk size", () => {
  it.each([
    ["short paragraphs", paragraphs(40, 3)],
    ["paragraphs that don't pack evenly", paragraphs(20, 19)],
    ["one long paragraph", prose(0, 200)],
    ["a long text with no sentences", "pool ".repeat(3000)],
    ["a long text with no spaces", "連接池".repeat(1500)],
    ["a long line of data", "aGVsbG8gd29ybGQ".repeat(1000)],
    ["emoji", "🏊🏽‍♀️".repeat(800)],
  ])("stays within bounds for %s", (_, text) => {
    const chunks = chunksOf(text);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.tokenCount).toBe(countTokens(chunk.text));
      expect(chunk.tokenCount).toBeLessThanOrEqual(CHUNK_SIZE.max);
      expect(chunk.text.isWellFormed()).toBe(true);
    }
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.tokenCount).toBeGreaterThanOrEqual(CHUNK_SIZE.min - 5);
    }
  });

  it("fills chunks to about the target", () => {
    for (const chunk of chunksOf(paragraphs(40, 3)).slice(0, -1)) {
      expect(chunk.tokenCount).toBeGreaterThan(CHUNK_SIZE.target - 60);
      expect(chunk.tokenCount).toBeLessThanOrEqual(CHUNK_SIZE.target);
    }
  });

  it("loses no text", () => {
    const seen = new Set(chunksOf(paragraphs(12, 19)).flatMap(sentenceNumbers));
    expect(seen.size).toBe(12 * 19);
  });

  it("adds a short ending to the chunk before it", () => {
    const chunks = chunksOf(`${prose(0, 50)}\n\nThe end.`);
    expect(chunks.at(-1)?.text).toMatch(/\n\nThe end\.$/);
    expect(chunks.at(-1)?.tokenCount).toBeGreaterThan(CHUNK_SIZE.min);
  });
});

describe("overlap", () => {
  it("repeats about 60 tokens of whole sentences", () => {
    const chunks = chunksOf(prose(0, 200));
    for (const [i, chunk] of chunks.slice(1).entries()) {
      const shared = sharedText(chunks[i]!, chunk);
      expect(shared).toMatch(/^Sentence .*\.$/);
      expect(countTokens(shared)).toBeGreaterThanOrEqual(50);
      expect(countTokens(shared)).toBeLessThanOrEqual(90);
    }
  });

  it("repeats the end of a sentence that is too long to repeat whole", () => {
    const words = Array.from({ length: 1000 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunksOf(words);
    for (const [i, chunk] of chunks.slice(1).entries()) {
      const shared = sharedText(chunks[i]!, chunk);
      expect(shared).toMatch(/^word/);
      expect(countTokens(shared)).toBeGreaterThanOrEqual(30);
      expect(countTokens(shared)).toBeLessThanOrEqual(90);
    }
  });
});

describe("short saves", () => {
  it("makes one chunk, unchanged", () => {
    const text =
      "# Pooling\n\nUse pgbouncer.\n\n## Why\n\nConnections cost memory.";
    expect(chunksOf(text)).toEqual([
      {
        position: 0,
        heading: "Pooling",
        context: "Pooling",
        text: "Pooling\n\nUse pgbouncer.\n\nWhy\n\nConnections cost memory.",
        tokenCount: 13,
        metadata: {},
      },
    ]);
  });

  it("makes one chunk of anything up to the maximum", () => {
    const text = paragraphs(5, 9);
    expect(countTokens(text)).toBeGreaterThan(CHUNK_SIZE.target);
    expect(chunksOf(text)).toHaveLength(1);
  });

  it.each([undefined, null, "", " \n\n \n"])("makes none of %j", (text) => {
    expect(chunkItem({ title: "Only a title", text }).chunks).toEqual([]);
  });
});

describe("headings", () => {
  it("starts a chunk at a section, and names it in the context", () => {
    const { chunks } = chunkItem({
      title: "Postgres",
      site: "example.com",
      text: `${prose(0, 20)}\n\n## Pool size\n\n${prose(20, 60)}`,
    });
    expect(chunks.map((chunk) => chunk.context)).toEqual([
      "Postgres | example.com",
      "Postgres | example.com | Pool size",
    ]);
    expect(chunks[1]?.text).toContain("Pool size\n\nSentence 20 ");
  });

  it("keeps small sections together, with their headings", () => {
    const sections = Array.from(
      { length: 20 },
      (_, i) => `## Part ${i}\n\n${prose(i * 4, i * 4 + 4)}`,
    ).join("\n\n");
    const chunks = chunksOf(sections);
    expect(chunks.length).toBeLessThan(10);
    expect(chunks[0]?.heading).toBe("Part 0");
    expect(chunks[0]?.text).toContain("\n\nPart 1\n\nSentence 4 ");
  });

  it("doesn't take code or tags for headings", () => {
    const text = "# install it\npnpm add pg\n\n#postgres\n\n#### Small print";
    expect(chunksOf(text)[0]).toMatchObject({ heading: null, text });
  });
});

it("keeps line breaks and indentation", () => {
  const code = "function add(a, b) {\n  return a + b;\n}";
  expect(chunksOf(`Example:\n\n${code}`)[0]?.text).toBe(`Example:\n\n${code}`);
});

it("counts special tokens as plain text", () => {
  expect(chunksOf("Ends with <|endoftext|>.")[0]?.tokenCount).toBeGreaterThan(
    5,
  );
});

it("handles the longest text a save can have", () => {
  const { chunks, truncated } = chunkItem({ text: "連接池".repeat(166_666) });
  expect(truncated).toBe(true);
  expect(chunks).toHaveLength(MAX_CHUNKS);
});

it("gives the selection and note the first chunk", () => {
  const { chunks } = chunkItem({
    title: "Postgres",
    selection: "Use transaction mode.",
    note: "For the side project",
    text: "The whole article.",
  });
  expect(chunks).toMatchObject([
    {
      position: 0,
      context: "Postgres",
      text: "Use transaction mode.\n\nFor the side project",
    },
    { position: 1, text: "The whole article." },
  ]);
});

it("keeps the first 300 chunks of a very long save", () => {
  const long = chunkItem({ note: "Read this", text: paragraphs(3200, 3) });
  expect(long.truncated).toBe(true);
  expect(long.chunks).toHaveLength(MAX_CHUNKS);
  expect(long.chunks.map((chunk) => chunk.position)).toEqual(
    Array.from({ length: MAX_CHUNKS }, (_, i) => i),
  );
  expect(long.chunks[0]?.text).toBe("Read this");

  expect(chunkItem({ text: paragraphs(40, 3) }).truncated).toBe(false);
});

describe("transcripts", () => {
  const transcript = Array.from({ length: 200 }, (_, i) => ({
    text: `line ${i} about how\nconnection pools work`,
    start: i * 4.5,
  }));

  it("records where each chunk begins", () => {
    const { chunks } = chunkItem({ transcript });
    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) {
      const line = Number(
        /^line (\d+) about how connection/.exec(chunk.text)?.[1],
      );
      expect(chunk.metadata.t_start).toBe(Math.floor(line * 4.5));
      expect(chunk.tokenCount).toBeLessThanOrEqual(CHUNK_SIZE.max);
    }
  });

  it("keeps the description apart", () => {
    const { chunks } = chunkItem({ text: "A talk.", transcript });
    expect(chunks[0]).toMatchObject({ text: "A talk.", metadata: {} });
    expect(chunks[1]?.metadata).toEqual({ t_start: 0 });
  });
});

it("puts the context in front of the text to embed", () => {
  expect(embeddingText({ context: "Title | site", text: "Body" })).toBe(
    "Title | site\n\nBody",
  );
  expect(embeddingText({ context: null, text: "Body" })).toBe("Body");
});
