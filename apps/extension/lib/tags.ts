import { MAX_LENGTH, MAX_TAGS } from "@sb/shared";

/** Adds tags typed with commas between them. Follows the API's rules, so none is refused. */
export function addTags(tags: string[], typed: string): string[] {
  const added = typed
    .split(",")
    .map((tag) => tag.trim().toLowerCase().slice(0, MAX_LENGTH.tag).trim())
    .filter(Boolean);
  return [...new Set([...tags, ...added])].slice(0, MAX_TAGS);
}
