import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Stop } from "./stop";

export const QUERY_KINDS = ["lookup", "topic", "vague"] as const;

const querySchema = z.object({
  id: z.string().min(1),
  query: z.string().trim().min(1).max(500),
  /** `lookup`: one known save. `topic`: several. `vague`: in other words than the save's. */
  kind: z.enum(QUERY_KINDS),
});
export type Query = z.infer<typeof querySchema>;
export type QueryKind = Query["kind"];

const labelSchema = z.object({
  query_id: z.string().min(1),
  /** The save's `saveKey`, not its database id, so that labels survive saving it again. */
  canonical_url: z.string().min(1),
  /** 0 irrelevant, 1 related, 2 relevant, 3 exactly it. */
  grade: z.number().int().min(0).max(3),
});
export type Label = z.infer<typeof labelSchema>;

/** A search result that `eval:label` asks about. */
const candidateSchema = z.object({
  query_id: z.string(),
  canonical_url: z.string(),
  name: z.string(),
  site: z.string().nullable(),
  url: z.string().nullable(),
  passage: z.string().nullable(),
});
export type Candidate = z.infer<typeof candidateSchema>;

/** Whether a query may be committed, and what the answer was about. */
const decisionSchema = z.object({
  query_id: z.string(),
  query: z.string(),
  pages: z.array(z.string()),
  publish: z.boolean(),
});
export type Decision = z.infer<typeof decisionSchema>;

/** A list of rows in a file, one JSON object per line. */
export interface Table<T> {
  path: string;
  read(): T[];
  write(rows: T[]): void;
}

function table<T>(path: string, schema: z.ZodType<T>): Table<T> {
  return {
    path,
    read() {
      if (!existsSync(path)) return [];
      return readFileSync(path, "utf8")
        .split("\n")
        .flatMap((line, index) => {
          if (!line.trim()) return [];
          const row = schema.safeParse(parseJson(line));
          if (row.success) return [row.data];
          throw new Stop(
            `Line ${index + 1} of ${path} isn't valid: ${line}\n${z.prettifyError(row.error)}`,
          );
        });
    },
    write(rows) {
      replaceFile(path, rows.map((row) => JSON.stringify(row) + "\n").join(""));
    },
  };
}

/** Every file of the eval. A test uses a folder of its own. */
export function evalFiles(
  root = fileURLToPath(new URL("..", import.meta.url)),
) {
  return {
    /** Committed, so only what may be public. `pnpm eval` reads these. */
    published: {
      queries: table(join(root, "queries.jsonl"), querySchema),
      labels: table(join(root, "qrels.jsonl"), labelSchema),
    },
    /** Everything, not committed. The labeling tools work on these. */
    working: {
      queries: table(join(root, "private/queries.jsonl"), querySchema),
      labels: table(join(root, "private/qrels.jsonl"), labelSchema),
    },
    pool: table(join(root, "private/pool.jsonl"), candidateSchema),
    decisions: table(join(root, "private/decisions.jsonl"), decisionSchema),
    results: join(root, "results.md"),
    runs: join(root, "results"),
    embeddings: join(root, ".cache/embeddings.json"),
    reranks: join(root, ".cache/reranks.json"),
  };
}
export type EvalFiles = ReturnType<typeof evalFiles>;

/** Writes a new file and then swaps it in, so that a crash can't leave half of one. */
export function replaceFile(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.new`, content);
  renameSync(`${path}.new`, path);
}

/** `q001`, `q002` and so on. */
export function nextQueryId(queries: Query[]): string {
  const numbers = queries.map(({ id }) =>
    Number(/^q(\d+)$/.exec(id)?.[1] ?? 0),
  );
  return `q${String(Math.max(0, ...numbers) + 1).padStart(3, "0")}`;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
