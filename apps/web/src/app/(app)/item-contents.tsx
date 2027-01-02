import type { Item } from "@sb/shared";
import { LocalDate } from "@/components/local-date";
import { describeStatus, type StatusText } from "@/lib/item-status";
import { placeOf } from "@/lib/place";

const TONE: Record<StatusText["tone"], string> = {
  working: "border-line text-muted",
  partial: "border-control-line",
  problem: "border-danger text-danger",
};

/** Everything about a save but its name: the selection, note, status, site, date and tags. */
export function ItemContents({
  item,
  full = false,
}: {
  item: Item;
  /** For the save's own page: all of the selection, and what its status means. */
  full?: boolean;
}) {
  const place = placeOf(item);
  const status = describeStatus(item);

  return (
    <>
      {item.selection && (
        <blockquote
          className={`border-line text-muted border-l-2 pl-3 text-sm wrap-anywhere whitespace-pre-line ${full ? "" : "line-clamp-4"}`}
        >
          {item.selection}
        </blockquote>
      )}
      {item.note && (
        <p className="text-sm wrap-anywhere whitespace-pre-line">{item.note}</p>
      )}
      {status && (full || item.error) && (
        <p
          className={`text-sm ${status.tone === "problem" ? "text-danger" : "text-muted"}`}
        >
          {status.detail}
        </p>
      )}
      <p className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {status && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${TONE[status.tone]}`}
          >
            {status.tone === "working" && (
              <span
                aria-hidden
                className="size-1.5 rounded-full bg-current motion-safe:animate-pulse"
              />
            )}
            {status.label}
          </span>
        )}
        {place && <span className="max-w-72 truncate">{place}</span>}
        <LocalDate iso={item.savedAt} />
        {item.tags.map((tag) => (
          <span key={tag}>#{tag}</span>
        ))}
      </p>
    </>
  );
}
