import type { NextRequest } from "next/server";
import { parseId, withAuth } from "@/server/api";
import { revokeToken } from "@/server/tokens";

export function DELETE(
  request: NextRequest,
  context: RouteContext<"/api/tokens/[id]">,
) {
  return withAuth(request, async (auth) => {
    const { id } = await context.params;
    await revokeToken(auth, parseId(id, "That token doesn't exist."));
    return new Response(null, { status: 204 });
  });
}
