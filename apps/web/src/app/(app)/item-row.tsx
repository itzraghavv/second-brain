import type { Item, ItemStatus } from "@sb/shared";
import { LocalDate } from "@/components/local-date";
import { DeleteButton } from "./delete-button";

const STATUS: Record<ItemStatus, { label: string; className: string }> = {
  queued: { label: "Queued", className: "border-line text-muted" },
  processing: { label: "Processing", className: "border-control-line" },
  ready: { label: "Ready", className: "border-line bg-surface" },
  failed: { label: "Failed", className: "border-danger text-danger" },
};

export function ItemRow({ item }: { item: Item }) {
  const name = item.title ?? (item.url && withoutScheme(item.url)) ?? "Note";
  const site = item.site ?? (item.url && new URL(item.url).hostname);
  const status = STATUS[item.status];

  return (
    <li className="border-line flex items-start justify-between gap-4 border-b py-4 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h3 className="line-clamp-3 font-medium wrap-anywhere">
          {item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {name}
            </a>
          ) : (
            name
          )}
        </h3>
        {item.selection && (
          <blockquote className="border-line text-muted line-clamp-4 border-l-2 pl-3 text-sm wrap-anywhere whitespace-pre-line">
            {item.selection}
          </blockquote>
        )}
        {item.note && (
          <p className="text-sm wrap-anywhere whitespace-pre-line">
            {item.note}
          </p>
        )}
        {item.error && <p className="text-danger text-sm">{item.error}</p>}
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
      </div>
      <DeleteButton id={item.id} name={name} />
    </li>
  );
}

function withoutScheme(url: string) {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}
