/** The grade each save got for one query, from 0 (irrelevant) to 3 (exactly it), by id. */
export type Grades = ReadonlyMap<string, number>;

/** From this grade on, a save counts as a right answer. */
export const RELEVANT_GRADE = 2;

// `ranked` holds ids, best first, each once. A save without a grade counts as irrelevant.

/** The share of all right answers that are in the top k. */
export function recallAt(k: number, ranked: string[], grades: Grades): number {
  const relevant = [...grades.values()].filter(isRelevant).length;
  if (relevant === 0) throw new RangeError("No save is relevant.");
  const found = ranked
    .slice(0, k)
    .filter((id) => isRelevant(grades.get(id) ?? 0));
  return found.length / relevant;
}

/** 1 / the rank of the first right answer, or 0 if none is in the top k. */
export function reciprocalRankAt(
  k: number,
  ranked: string[],
  grades: Grades,
): number {
  const index = ranked
    .slice(0, k)
    .findIndex((id) => isRelevant(grades.get(id) ?? 0));
  return index === -1 ? 0 : 1 / (index + 1);
}

/** How close the top k is to the best possible order. 1 is perfect. */
export function ndcgAt(k: number, ranked: string[], grades: Grades): number {
  const ideal = dcg([...grades.values()].sort((a, b) => b - a).slice(0, k));
  if (ideal === 0) throw new RangeError("No save has a grade above 0.");
  return dcg(ranked.slice(0, k).map((id) => grades.get(id) ?? 0)) / ideal;
}

/** Discounted cumulative gain: good saves count more, and more so near the top. */
function dcg(grades: number[]): number {
  return grades.reduce(
    (sum, grade, index) => sum + (2 ** grade - 1) / Math.log2(index + 2),
    0,
  );
}

/**
 * Intra-list similarity: the mean cosine similarity over all pairs of results. Lower means
 * more varied results. Null for fewer than two, which have no pairs.
 */
export function intraListSimilarity(vectors: number[][]): number | null {
  const similarities = vectors.flatMap((a, index) =>
    vectors.slice(index + 1).map((b) => cosine(a, b)),
  );
  return mean(similarities);
}

/** How alike two vectors are: 1 if they point the same way, 0 if they have nothing in common. */
export function cosine(a: number[], b: number[]): number {
  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
}

function dot(a: number[], b: number[]): number {
  return a.reduce((sum, value, index) => sum + value * b[index]!, 0);
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** The smallest value that at least p percent of the values don't exceed. */
export function percentile(p: number, values: number[]): number | null {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? null;
}

function isRelevant(grade: number): boolean {
  return grade >= RELEVANT_GRADE;
}
