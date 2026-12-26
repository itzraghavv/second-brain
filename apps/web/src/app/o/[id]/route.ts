import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/auth";
import { openItem } from "@/server/items";

const idSchema = z.uuid();
// Links with a broken search or moment still open the save.
const querySchema = z.object({
  s: z.uuid().optional().catch(undefined),
  t: z.coerce.number().positive().optional().catch(undefined),
});

/** Opens a save. `openHref` makes the links. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/o/[id]">,
) {
  const auth = await requireAuth();
  const { id } = await params;
  const { s, t } = querySchema.parse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  const url = idSchema.safeParse(id).success
    ? await openItem(auth, id, { searchId: s, moment: t })
    : undefined;

  // The save's own page shows a note, and says so if the save doesn't exist.
  const target =
    url ?? new URL(`/items/${encodeURIComponent(id)}`, request.url);
  return new Response(null, {
    status: 302,
    headers: { location: String(target), "cache-control": "no-store" },
  });
}
