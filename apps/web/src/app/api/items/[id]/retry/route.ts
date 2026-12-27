import type { NextRequest } from "next/server";
import { parseId, withAuth } from "@/server/api";
import { retryItem } from "@/server/items";
import { processSoon } from "@/server/worker";

export const maxDuration = 300;

export function POST(
  request: NextRequest,
  context: RouteContext<"/api/items/[id]/retry">,
) {
  return withAuth(request, async (auth) => {
    const { id } = await context.params;
    const item = await retryItem(auth, parseId(id, "That save doesn't exist."));
    if (item.status === "queued") processSoon(item.id);
    return Response.json(item);
  });
}
