import type { Item, ItemStatus } from "@sb/shared";
import { LocalDate } from "@/components/local-date";

const STATUS: Record<ItemStatus, { label: string; className: string }> = {
  queued: { label: "Queued", className: "border-line text-muted" },
  processing: { label: "Processing", className: "border-control-line" },
  ready: { label: "Ready", className: "border-line bg-surface" },
  failed: { label: "Failed", className: "border-danger text-danger" },
};

/** Everything about a save but its name: the selection, note, status, site, date and tags. */
export function ItemContents({
  item,
  full = false,
}: {
  item: Item;
  /** Shows all of the selection instead of its first lines. */
  full?: boolean;
}) {
  const site = item.site ?? (item.url && new URL(item.url).hostname);
  const status = STATUS[item.status];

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
      {item.error && (
        <p
          className={`text-sm ${item.status === "failed" ? "text-danger" : "text-muted"}`}
        >
          {item.error}
        </p>
      )}
      <p className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span
          className={`rounded-full border px-2 py-0.5 text-xs font-medium ${status.className}`}
        >
          {status.label}
        </span>
        {site && <span>{site}</span>}
        <LocalDate iso={item.savedAt} />
        {item.tags.map((tag) => (
          <span key={tag}>#{tag}</span>
        ))}
      </p>
    </>
  );
}
