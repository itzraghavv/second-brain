import type { NextRequest } from "next/server";
import { parseId, withAuth } from "@/server/api";
import { getRelatedItems } from "@/server/items";

export function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/items/[id]/related">,
) {
  return withAuth(
    request,
    async (auth) => {
      const id = parseId((await params).id, "That save doesn't exist.");
      return Response.json(await getRelatedItems(auth, id));
    },
    { tokens: true },
  );
}
