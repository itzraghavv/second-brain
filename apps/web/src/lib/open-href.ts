/**
 * The address that opens a save. It goes through the app, which counts the opening, notes
 * the click if a search led there, and sends the browser on.
 */
export function openHref(
  id: string,
  from: { searchId?: string | null; moment?: number | null } = {},
): string {
  const params = new URLSearchParams();
  if (from.searchId) params.set("s", from.searchId);
  if (from.moment) params.set("t", String(from.moment));
  return params.size > 0 ? `/o/${id}?${params}` : `/o/${id}`;
}
