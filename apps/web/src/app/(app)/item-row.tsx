import { type Item, itemName } from "@sb/shared";
import Link from "next/link";
import { canRetry } from "@/lib/can-retry";
import { openHref } from "@/lib/open-href";
import { DeleteButton } from "./delete-button";
import { ItemContents } from "./item-contents";
import { RetryButton } from "./retry-button";

export function ItemRow({ item }: { item: Item }) {
  // A note's own words are right below, so it isn't named after them.
  const name = itemName({ title: item.title, url: item.url });

  return (
    <li className="border-line flex items-start justify-between gap-4 border-b py-4 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h3 className="line-clamp-3 font-medium wrap-anywhere">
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
        </h3>
        <ItemContents item={item} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {canRetry(item) && <RetryButton id={item.id} name={name} />}
        <Link
          href={`/items/${item.id}`}
          aria-label={`Details of ${name}`}
          className="button button-quiet"
        >
          Details
        </Link>
        <DeleteButton id={item.id} name={name} />
      </div>
    </li>
  );
}
