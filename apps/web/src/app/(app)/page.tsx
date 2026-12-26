import { sourceTypeSchema, type SourceType } from "@sb/shared";
import Link from "next/link";
import { Suspense } from "react";
import { requireAuth } from "@/server/auth";
import { decodeCursor } from "@/server/cursor";
import { listItems } from "@/server/items";
import { ItemRow } from "./item-row";
import { SaveForm } from "./save-form";

const PAGE_SIZE = 50;

const FILTERS: { label: string; source?: SourceType }[] = [
  { label: "All" },
  { label: "Web", source: "web" },
  { label: "X", source: "x" },
  { label: "YouTube", source: "youtube" },
  { label: "Notes", source: "note" },
];

export default function HomePage(props: PageProps<"/">) {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="sr-only">Second Brain</h1>
      <SaveForm />
      <Suspense fallback={<p className="text-muted">Loading your saves…</p>}>
        <Saves searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Saves({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const auth = await requireAuth();
  const params = await searchParams;

  // An address with a filter or page we don't know shows everything from the start.
  const source = sourceTypeSchema.safeParse(params.source).data;
  const cursor =
    typeof params.cursor === "string" && decodeCursor(params.cursor)
      ? params.cursor
      : undefined;

  const { items, nextCursor } = await listItems(auth, {
    source,
    cursor,
    limit: PAGE_SIZE,
  });

  return (
    <section aria-labelledby="saves" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="saves" className="text-xl font-semibold tracking-tight">
          Your saves
        </h2>
        <nav aria-label="Filter by kind" className="flex flex-wrap gap-1">
          {FILTERS.map((filter) => (
            <Link
              key={filter.label}
              href={listHref(filter.source)}
              aria-current={filter.source === source ? "page" : undefined}
              className="button button-quiet aria-[current=page]:bg-surface aria-[current=page]:border-line"
            >
              {filter.label}
            </Link>
          ))}
        </nav>
      </div>
      {items.length === 0 ? (
        <p className="text-muted py-4">
          {source || cursor ? (
            "Nothing here."
          ) : (
            <>
              Nothing saved yet. Add a link or a note above, or{" "}
              <Link href="/import" className="underline underline-offset-4">
                import your bookmarks
              </Link>
              .
            </>
          )}
        </p>
      ) : (
        <ul>
          {items.map((item) => (
            <ItemRow key={item.id} item={item} />
          ))}
        </ul>
      )}
      {(cursor || nextCursor) && (
        <nav aria-label="Pages" className="flex justify-between">
          {cursor ? (
            <Link href={listHref(source)} className="button button-secondary">
              Back to newest
            </Link>
          ) : (
            <span />
          )}
          {nextCursor && (
            <Link
              href={listHref(source, nextCursor)}
              className="button button-secondary"
            >
              Older saves
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}

function listHref(source?: SourceType, cursor?: string): string {
  const params = new URLSearchParams();
  if (source) params.set("source", source);
  if (cursor) params.set("cursor", cursor);
  return params.size > 0 ? `/?${params}` : "/";
}
