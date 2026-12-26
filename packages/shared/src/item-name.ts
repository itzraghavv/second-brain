import type { Item } from "./api";

const MAX_NAME_LENGTH = 120;

/** What to call a save in a list: its title, else its address, else how its note begins. */
export function itemName({
  title,
  url,
  note,
}: Pick<Item, "title" | "url"> & { note?: string | null }): string {
  if (title) return title;
  if (url) return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const firstLine = note?.trim().split("\n", 1)[0]?.trim() ?? "";
  if (firstLine.length <= MAX_NAME_LENGTH) return firstLine || "Note";
  return `${firstLine.slice(0, MAX_NAME_LENGTH).toWellFormed().trimEnd()}…`;
}
