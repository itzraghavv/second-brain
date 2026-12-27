import { cosine } from "../metrics";

export interface Diversifiable {
  /** How well it matches. Any scale, as long as higher is better. */
  relevance: number;
  /** Null if it has none. It then counts as unlike everything else. */
  vector: number[] | null;
}

/**
 * Maximal marginal relevance: picks `count` results one by one, each time the best mix of a
 * good match and little likeness to what was picked before. So the same story from three
 * sites doesn't take three places. The first is always the best match.
 *
 * score = lambda * relevance - (1 - lambda) * likeness to the most similar earlier pick
 */
export function pickVaried<T extends Diversifiable>(
  items: T[],
  lambda: number,
  count: number,
): T[] {
  // Relevance is stretched to 0..1, to be on the same scale as the likeness.
  const relevances = items.map(({ relevance }) => relevance);
  const min = Math.min(...relevances);
  const range = Math.max(...relevances) - min;

  const left = items
    .map((item) => ({
      item,
      relevance: range === 0 ? 1 : (item.relevance - min) / range,
      likeness: 0,
    }))
    // For the first pick and for ties, whatever lambda is.
    .sort((a, b) => b.relevance - a.relevance);
  const picked: T[] = [];

  while (picked.length < count && left.length > 0) {
    let best = 0;
    if (picked.length > 0) {
      const scores = left.map(
        ({ relevance, likeness }) =>
          lambda * relevance - (1 - lambda) * likeness,
      );
      best = scores.indexOf(Math.max(...scores));
    }
    const [{ item }] = left.splice(best, 1) as [(typeof left)[number]];
    picked.push(item);

    for (const other of left) {
      if (!item.vector || !other.item.vector) continue;
      const likeness = cosine(item.vector, other.item.vector);
      other.likeness =
        picked.length === 1 ? likeness : Math.max(other.likeness, likeness);
    }
  }
  return picked;
}
