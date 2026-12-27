import type { Passage } from "@sb/shared";

/** Longest passage, in characters, not counting the "…" where it was cut. */
export const PASSAGE_LENGTH = 280;

/** Some room before the first match, so that it doesn't start the passage. */
const LEAD = 60;

const WORD = /[\p{L}\p{N}]+/gu;

/** Words that are in nearly every text. Postgres ignores them too. */
const STOPWORDS = new Set(
  (
    "a about after all also am an and any are as at be because been before being but by " +
    "can could did do does doing for from had has have having he her here him his how i if " +
    "in into is it its just me more most my no nor not now of off on once only or other our " +
    "out over own she so some such than that the their them then there these they this " +
    "those through to too under until up very was we were what when where which while who " +
    "whom why will with you your"
  ).split(" "),
);

interface Match {
  start: number;
  end: number;
  stem: string;
}

/** The part of a chunk that fits the query best, and where the query's words are in it. */
export function findPassage(query: string, text: string): Passage {
  const matches = findMatches(query, text);
  const { start, end } = bestWindow(matches, text);

  const before = start > 0 ? "…" : "";
  const after = end < text.length ? "…" : "";
  const shift = before.length - start;
  return {
    text: before + text.slice(start, end) + after,
    highlights: matches
      .filter((match) => match.start >= start && match.end <= end)
      .map((match) => [match.start + shift, match.end + shift]),
  };
}

function findMatches(query: string, text: string): Match[] {
  // `-word` and `-"some words"` ask for texts without them.
  const wanted = query.replace(/(^|\s)-("[^"]*"?|\S+)/g, " ");
  const stems = new Set(
    (wanted.toLowerCase().match(WORD) ?? [])
      .filter((word) => !STOPWORDS.has(word))
      .map(stem),
  );
  if (stems.size === 0) return [];

  return [...text.matchAll(WORD)].flatMap((found) => {
    const word = stem(found[0].toLowerCase());
    const start = found.index;
    return stems.has(word)
      ? [{ start, end: start + found[0].length, stem: word }]
      : [];
  });
}

/** The stretch with the most different query words, then the most matches, then the first. */
function bestWindow(matches: Match[], text: string) {
  if (text.length <= PASSAGE_LENGTH) return { start: 0, end: text.length };

  let best = { from: 0, words: 0, count: 0 };
  matches.forEach((first, index) => {
    const from = Math.max(0, first.start - LEAD);
    const inside = matches
      .slice(index)
      .filter((match) => match.end <= from + PASSAGE_LENGTH);
    const words = new Set(inside.map((match) => match.stem)).size;
    if (
      words > best.words ||
      (words === best.words && inside.length > best.count)
    ) {
      best = { from, words, count: inside.length };
    }
  });

  const from = Math.min(best.from, text.length - PASSAGE_LENGTH);
  return {
    start: from === 0 ? 0 : wordStart(text, from),
    end: wordEnd(text, from + PASSAGE_LENGTH),
  };
}

/** The first start of a word at or after a position, unless that is far away. */
function wordStart(text: string, from: number): number {
  const gap = text.slice(from - 1, from + LEAD / 2).search(/\s\S/);
  return gap === -1 ? wholeCharacter(text, from) : from + gap;
}

/** The last end of a word at or before a position, unless that is far away. */
function wordEnd(text: string, to: number): number {
  if (to >= text.length) return text.length;
  const tail = text.slice(to - LEAD / 2, to + 1);
  const gap = /\s+\S*$/.exec(tail);
  return gap ? to - LEAD / 2 + gap.index : wholeCharacter(text, to);
}

/** Moves a position out of the middle of an emoji. */
function wholeCharacter(text: string, position: number): number {
  return /[\uDC00-\uDFFF]/.test(text[position] ?? "") ? position - 1 : position;
}

/**
 * Cuts common English endings, so that "pooling" also marks "pool" and "pooled". Postgres
 * decides what matches, with better rules; this only decides what is marked.
 */
function stem(word: string): string {
  if (word.length < 4) return word;
  return word
    .replace(/(?<=ss|x|ch|sh)es$|(?<![su])s$/, "")
    .replace(/(?<=[a-z]{2})ie$/, "y")
    .replace(/(?<=[aeiouy][a-z]*)(?:ing|ed)$/, "")
    .replace(/([b-df-hj-km-np-rtv-y])\1$/, "$1")
    .replace(/(?<=[a-z]{3})e$/, "")
    .replace(/(?<=[a-z]{2})i$/, "y");
}
