import {
  type EvalFiles,
  nextQueryId,
  type Query,
  type QueryKind,
} from "./files";

/** How many queries of each kind the eval is planned with. */
export const TARGETS: Record<QueryKind, number> = {
  lookup: 20,
  topic: 15,
  vague: 15,
};

/** Adds a query, unless it is there already. Returns it either way. */
export function addQuery(
  { working }: EvalFiles,
  text: string,
  kind: QueryKind,
): Query {
  const queries = working.queries.read();
  const known = queries.find(
    ({ query }) => query.toLowerCase() === text.toLowerCase(),
  );
  if (known) return known;
  const added = { id: nextQueryId(queries), query: text, kind };
  working.queries.write([...queries, added]);
  return added;
}

/** Saves a grade, in place of an earlier one for the same query and save. */
export function setLabel(
  { working }: EvalFiles,
  queryId: string,
  key: string,
  grade: number,
) {
  const others = working.labels
    .read()
    .filter((l) => l.query_id !== queryId || l.canonical_url !== key);
  working.labels.write([
    ...others,
    { query_id: queryId, canonical_url: key, grade },
  ]);
}

/** For example "lookup 12/20, topic 0/15, vague 3/15". */
export function progress(queries: Query[]): string {
  return Object.entries(TARGETS)
    .map(([kind, target]) => {
      const count = queries.filter((query) => query.kind === kind).length;
      return `${kind} ${count}/${target}`;
    })
    .join(", ");
}
