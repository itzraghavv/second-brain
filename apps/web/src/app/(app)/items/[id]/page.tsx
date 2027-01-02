import { itemName, type RelatedItem } from "@sb/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LocalDate } from "@/components/local-date";
import { canRetry } from "@/lib/can-retry";
import { openHref } from "@/lib/open-href";
import { placeOf } from "@/lib/place";
import { parseId, RequestError } from "@/server/api";
import { type Auth, requireAuth } from "@/server/auth";
import { getItem, getRelatedItems } from "@/server/items";
import { AutoRefresh } from "../../auto-refresh";
import { DeleteButton } from "../../delete-button";
import { ItemContents } from "../../item-contents";
import { EditButton, ItemEditor } from "../../item-editor";
import { RetryButton } from "../../retry-button";

export const metadata: Metadata = { title: "Save" };

export default function ItemPage({ params }: PageProps<"/items/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading this save…</p>}>
      <Details params={params} />
    </Suspense>
  );
}

async function Details({ params }: Pick<PageProps<"/items/[id]">, "params">) {
  const auth = await requireAuth();
  const { item, related } = await load(auth, (await params).id);
  const name = itemName({ title: item.title, url: item.url });
  const waiting = item.status === "queued" || item.status === "processing";

  return (
    <div className="flex flex-col gap-8">
      {waiting && <AutoRefresh />}
      <article className="flex flex-col gap-3">
        <ItemEditor item={item}>
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {item.url ? (
              <a
                href={openHref(item.id)}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 hover:underline"
              >
                {name}
              </a>
            ) : (
              name
            )}
          </h1>
          <ItemContents item={item} full />
          <div className="-ml-2.5 flex flex-wrap items-center gap-1">
            {canRetry(item) && <RetryButton id={item.id} name={name} />}
            <EditButton name={name} />
            <DeleteButton id={item.id} name={name} leaveTo="/" />
          </div>
        </ItemEditor>
      </article>
      <section aria-labelledby="related" className="flex flex-col gap-2">
        <h2 id="related" className="text-xl font-semibold tracking-tight">
          Related saves
        </h2>
        {related.length > 0 ? (
          <ul>
            {related.map((other) => (
              <RelatedRow key={other.id} item={other} />
            ))}
          </ul>
        ) : (
          <p className="text-muted">
            {waiting
              ? "They show up here once this save has been read."
              : item.status === "failed"
                ? "This save couldn’t be read, so there is nothing to compare."
                : "Nothing you saved is close to this yet."}
          </p>
        )}
      </section>
    </div>
  );
}

function RelatedRow({ item }: { item: RelatedItem }) {
  const name = itemName(item);
  const place = placeOf(item);
  return (
    <li className="border-line flex flex-col gap-1 border-b py-3 last:border-b-0">
      <Link
        href={`/items/${item.id}`}
        className="line-clamp-2 font-medium wrap-anywhere underline-offset-4 hover:underline"
      >
        {name}
      </Link>
      <p className="text-muted flex flex-wrap gap-x-3 text-sm">
        {place && <span className="max-w-72 truncate">{place}</span>}
        <LocalDate iso={item.savedAt} />
      </p>
    </li>
  );
}

async function load(auth: Auth, param: string) {
  try {
    const id = parseId(param, "That save doesn't exist.");
    const [item, { items: related }] = await Promise.all([
      getItem(auth, id),
      getRelatedItems(auth, id),
    ]);
    return { item, related };
  } catch (error) {
    if (error instanceof RequestError && error.code === "not_found") notFound();
    throw error;
  }
}
