import { type Item, itemName } from "@sb/shared";

/**
 * Where a save is from: the site's name once the page has been read, else its address, which
 * tells apart two saves with the same title. Null if the save is named after its address.
 */
export function placeOf({
  title,
  site,
  url,
}: Pick<Item, "title" | "site" | "url">): string | null {
  return site ?? (title && url ? itemName({ title: null, url }) : null);
}
