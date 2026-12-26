import type { Passage, SearchResult } from "@sb/shared";
import { openHref } from "@/lib/open-href";

/** Where a result's link goes, and whether that leaves the app. */
export function resultLink(result: SearchResult, searchId: string | null) {
  return {
    href: openHref(result.itemId, { searchId, moment: result.moment }),
    // A note opens here, on its own page.
    ...(result.url && { target: "_blank", rel: "noreferrer" }),
  };
}

/** A passage with the query's words marked. */
export function MarkedPassage({ passage }: { passage: Passage }) {
  const { text, highlights } = passage;
  return highlights
    .map(([start, end], index) => (
      <span key={start}>
        {text.slice(highlights[index - 1]?.[1] ?? 0, start)}
        <mark className="bg-mark rounded-sm text-inherit">
          {text.slice(start, end)}
        </mark>
      </span>
    ))
    .concat(<span key="rest">{text.slice(highlights.at(-1)?.[1] ?? 0)}</span>);
}

/** "12:34", or "1:02:03" from an hour on. */
export function formatMoment(seconds: number): string {
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  const end = twoDigits(total % 60);
  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${end}`
    : `${minutes}:${end}`;
}
