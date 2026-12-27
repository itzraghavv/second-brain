import { RELEVANT_GRADE } from "@sb/core";
import type { Decision, EvalFiles, Label, Query } from "./files";
import { progress } from "./queries";
import { Stop } from "./stop";
import { plain, type ReadKey } from "./terminal";

/**
 * Sorts the queries by whether they may be committed.
 *
 * A query goes with all its answers or not at all: without one of its answers, finding that
 * page would count as a mistake. Results graded 0 are never committed, because they don't
 * change a score and would show what else was saved.
 */
export function sortQueries({ working, decisions }: EvalFiles) {
  const labels = working.labels.read();
  const decided = new Map(decisions.read().map((d) => [d.query_id, d]));

  const publishable: { queries: Query[]; labels: Label[] } = {
    queries: [],
    labels: [],
  };
  const undecided: { query: Query; pages: string[] }[] = [];
  const unanswered: Query[] = [];
  let kept = 0;

  for (const query of working.queries.read()) {
    const answers = labels.filter(
      (label) => label.query_id === query.id && label.grade > 0,
    );
    if (!answers.some(({ grade }) => grade >= RELEVANT_GRADE)) {
      unanswered.push(query);
      continue;
    }
    const pages = answers.map((label) => label.canonical_url).sort();
    const decision = decided.get(query.id);
    if (!decision || !covers(decision, query, pages)) {
      undecided.push({ query, pages });
    } else if (decision.publish) {
      publishable.queries.push(query);
      publishable.labels.push(...answers);
    } else {
      kept++;
    }
  }
  return { publishable, undecided, unanswered, kept };
}

/** A yes only counts for what was on the screen. */
function covers(decision: Decision, query: Query, pages: string[]): boolean {
  if (decision.query !== query.query) return false;
  return pages.every((page) => decision.pages.includes(page));
}

/** Asks about each query that has no answer yet, then writes the committed files. */
export async function reviewQueries(
  files: EvalFiles,
  readKey: ReadKey,
  print: (text: string) => void,
) {
  const { undecided } = sortQueries(files);
  if (files.working.queries.read().length === 0) {
    throw new Stop("There are no queries. Run pnpm eval:sample or eval:add.");
  }

  review: for (const [index, { query, pages }] of undecided.entries()) {
    print(`\n[${index + 1}/${undecided.length}] ${plain(query.query)}`);
    // In full: the end of an address may be the private part.
    for (const page of pages) print(`  ${plain(page, Infinity)}`);
    print("May this be public? y yes · n no, leave the query out · q quit");
    for (;;) {
      const key = await readKey();
      if (key === null || key === "q") break review;
      if (key !== "y" && key !== "n") continue;
      print(key === "y" ? "→ public" : "→ left out");
      files.decisions.write([
        ...files.decisions.read().filter((d) => d.query_id !== query.id),
        {
          query_id: query.id,
          query: query.query,
          pages,
          publish: key === "y",
        },
      ]);
      break;
    }
  }

  const { publishable, undecided: left, unanswered, kept } = sortQueries(files);
  files.published.queries.write(publishable.queries);
  files.published.labels.write(publishable.labels);
  print(`\nTo commit: ${progress(publishable.queries)}`);
  if (kept > 0) print(`Left out as private: ${kept}`);
  if (left.length > 0) print(`Not decided yet: ${left.length}`);
  if (unanswered.length > 0) {
    const ids = unanswered.map(({ id }) => id).join(", ");
    print(`Without a relevant save, so left out: ${ids}`);
  }
  const ids = new Set(publishable.queries.map(({ id }) => id));
  const labeled = new Set(
    files.working.labels
      .read()
      .map((label) => `${label.query_id} ${label.canonical_url}`),
  );
  const unlabeled = files.pool
    .read()
    .filter(
      (c) =>
        ids.has(c.query_id) && !labeled.has(`${c.query_id} ${c.canonical_url}`),
    ).length;
  if (unlabeled > 0) {
    print(
      `${unlabeled} results of these have no label and count as irrelevant. pnpm eval:label asks about them.`,
    );
  }
  print("Next: pnpm eval");
}

/** Whether the committed files are what publishing would write now. */
export function isUpToDate(files: EvalFiles): boolean {
  // A fresh clone only has the committed files.
  if (files.working.queries.read().length === 0) return true;
  const { publishable, undecided } = sortQueries(files);
  const text = (rows: object[]) =>
    rows
      .map((row) => JSON.stringify(row))
      .sort()
      .join("\n");
  return (
    undecided.length === 0 &&
    text(files.published.queries.read()) === text(publishable.queries) &&
    text(files.published.labels.read()) === text(publishable.labels)
  );
}
