import type { Item, UpdateItemInput } from "@sb/shared";

/**
 * Only what the user changed. A new title or note means reading the save again, and a field
 * left alone may have been changed elsewhere meanwhile.
 */
export function changesOf(
  item: Pick<Item, "title" | "note" | "tags">,
  edited: { title: string; note: string; tags: string[] },
): UpdateItemInput {
  // Forms send line breaks as \r\n.
  const title = edited.title.trim() || null;
  const note = edited.note.replaceAll("\r\n", "\n").trim() || null;
  const tags = [...new Set(edited.tags.map((tag) => tag.toLowerCase()))];
  return {
    ...(title !== item.title && { title }),
    ...(note !== item.note && { note }),
    ...(tags.join() !== item.tags.join() && { tags }),
  };
}
