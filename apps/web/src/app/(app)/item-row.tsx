import { type Item, itemName } from "@sb/shared";
import Link from "next/link";
import { canRetry } from "@/lib/can-retry";
import { openHref } from "@/lib/open-href";
import { DeleteButton } from "./delete-button";
import { ItemContents } from "./item-contents";
import { EditButton, ItemEditor } from "./item-editor";
import { RetryButton } from "./retry-button";

export function ItemRow({ item }: { item: Item }) {
  // A note's own words are right below, so it isn't named after them.
  const name = itemName({ title: item.title, url: item.url });

  return (
    <li className="border-line flex flex-col gap-2 border-b py-4 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <ItemEditor item={item}>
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
        <div className="-ml-2.5 flex flex-wrap items-center gap-1 sm:ml-0 sm:shrink-0 sm:flex-nowrap">
          {canRetry(item) && <RetryButton id={item.id} name={name} />}
          <Link
            href={`/items/${item.id}`}
            aria-label={`Details of ${name}`}
            className="button button-quiet"
          >
            Details
          </Link>
          <EditButton name={name} />
          <DeleteButton id={item.id} name={name} />
        </div>
      </ItemEditor>
    </li>
  );
}
