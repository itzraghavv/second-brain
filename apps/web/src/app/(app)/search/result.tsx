import { itemName, type SearchResult } from "@sb/shared";
import Link from "next/link";
import { LocalDate } from "@/components/local-date";
import { formatMoment, MarkedPassage, resultLink } from "../result-parts";
import { DebugRanks } from "./debug";

const MATCHED_BY: Record<
  SearchResult["matchedBy"][number],
  { label: string; title: string }
> = {
  keyword: { label: "Words", title: "This passage has the words you typed" },
  vector: { label: "Meaning", title: "This passage is close in meaning" },
  url: { label: "Address", title: "This is the page you typed" },
};

export function Result({
  result,
  searchId,
}: {
  result: SearchResult;
  searchId: string | null;
}) {
  const name = itemName(result);
  const site = result.site ?? (result.url && new URL(result.url).hostname);

  return (
    <li className="border-line flex items-start justify-between gap-4 border-b py-4 first:pt-0 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h2 className="line-clamp-3 font-medium wrap-anywhere">
          <a
            {...resultLink(result, searchId)}
            className="underline-offset-4 hover:underline"
          >
            {name}
          </a>
        </h2>
        {result.passage && (
          <p className="text-sm wrap-anywhere">
            <MarkedPassage passage={result.passage} />
          </p>
        )}
        <p className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="flex gap-1">
            <span className="sr-only">Matched by</span>
            {result.matchedBy.map((list) => (
              <span
                key={list}
                title={MATCHED_BY[list].title}
                className="border-line rounded-full border px-2 py-0.5 text-xs font-medium"
              >
                {MATCHED_BY[list].label}
              </span>
            ))}
          </span>
          {site && <span>{site}</span>}
          {result.moment && <span>at {formatMoment(result.moment)}</span>}
          <LocalDate iso={result.savedAt} />
          {result.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </p>
        {result.debug && <DebugRanks debug={result.debug} />}
      </div>
      {result.url && (
        <Link
          href={`/items/${result.itemId}`}
          aria-label={`Details of ${name}`}
          className="button button-quiet"
        >
          Details
        </Link>
      )}
    </li>
  );
}
