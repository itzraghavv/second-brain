/** Tags typed into one field, separated by commas. A # in front is allowed. */
export function completeTags(typed: string): string[] {
  return typed
    .split(",")
    .map((tag) => tag.trim().replace(/^#+/, "").trim())
    .filter(Boolean);
}
