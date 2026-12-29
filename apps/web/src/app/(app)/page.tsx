import { sourceTypeSchema, type SourceType } from "@sb/shared";
import Link from "next/link";
import { Suspense } from "react";
import { requireAuth } from "@/server/auth";
import { decodeCursor } from "@/server/cursor";
import { countItems, type ItemCounts, listItems } from "@/server/items";
import { AutoRefresh } from "./auto-refresh";
import { ItemRow } from "./item-row";
import { SaveForm } from "./save-form";

const PAGE_SIZE = 50;

interface Filter {
  source?: SourceType;
  /** Only the saves that couldn't be processed. */
  failed?: boolean;
}

const FILTERS: (Filter & { label: string })[] = [
  { label: "All" },
  { label: "Web", source: "web" },
  { label: "X", source: "x" },
  { label: "YouTube", source: "youtube" },
  { label: "Notes", source: "note" },
  { label: "Couldn’t read", failed: true },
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
  const failed = params.status === "failed";
  const source = failed
    ? undefined
    : sourceTypeSchema.safeParse(params.source).data;
  const filter = { source, failed };
  const cursor =
    typeof params.cursor === "string" && decodeCursor(params.cursor)
      ? params.cursor
      : undefined;

  const [{ items, nextCursor }, counts] = await Promise.all([
    listItems(auth, {
      source,
      status: failed ? "failed" : undefined,
      cursor,
      limit: PAGE_SIZE,
    }),
    countItems(auth),
  ]);

  return (
    <section aria-labelledby="saves" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 id="saves" className="text-xl font-semibold tracking-tight">
            Your saves
          </h2>
          <Total {...counts} />
        </div>
        <nav aria-label="Filter" className="flex flex-wrap gap-1">
          {FILTERS.filter(
            (item) => !item.failed || failed || counts.failed > 0,
          ).map((item) => (
            <Link
              key={item.label}
              href={listHref(item)}
              aria-current={
                item.source === source && Boolean(item.failed) === failed
                  ? "page"
                  : undefined
              }
              className="button button-quiet aria-[current=page]:bg-surface aria-[current=page]:border-line"
            >
              {item.label}
              {item.failed && counts.failed > 0 && ` (${counts.failed})`}
            </Link>
          ))}
        </nav>
      </div>
      {counts.waiting > 0 && <Progress waiting={counts.waiting} />}
      {items.length === 0 ? (
        <p className="text-muted py-4">
          {failed && !cursor ? (
            "Everything you saved could be read."
          ) : source || cursor ? (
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
            <Link href={listHref(filter)} className="button button-secondary">
              Back to newest
            </Link>
          ) : (
            <span />
          )}
          {nextCursor && (
            <Link
              href={listHref(filter, nextCursor)}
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

function Total({ waiting, failed, ready }: ItemCounts) {
  const total = waiting + failed + ready;
  if (total === 0) return null;
  return <p className="text-muted text-sm">{total.toLocaleString("en")}</p>;
}

/** What the app is doing, while there is work left. The page keeps itself up to date. */
function Progress({ waiting }: Pick<ItemCounts, "waiting">) {
  const saves =
    waiting === 1 ? "1 save" : `${waiting.toLocaleString("en")} saves`;
  return (
    <p className="text-muted text-sm">
      Reading {saves}, so you can search what&apos;s inside. You can close this
      page meanwhile.
      <AutoRefresh />
    </p>
  );
}

function listHref({ source, failed }: Filter, cursor?: string): string {
  const params = new URLSearchParams();
  if (source) params.set("source", source);
  if (failed) params.set("status", "failed");
  if (cursor) params.set("cursor", cursor);
  return params.size > 0 ? `/?${params}` : "/";
}
