import type { Me } from "@sb/shared";
import type { NextRequest } from "next/server";
import { withAuth } from "@/server/api";

/** Whose account this is. The extension uses it to check that its token still works. */
export function GET(request: NextRequest) {
  return withAuth(
    request,
    async ({ userId }) => Response.json({ id: userId } satisfies Me),
    { tokens: true },
  );
}
