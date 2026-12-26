import { searchSchema } from "@sb/shared";
import type { NextRequest } from "next/server";
import { parseRequest, withAuth } from "@/server/api";
import { searchSaves } from "@/server/search";

export function GET(request: NextRequest) {
  return withAuth(
    request,
    async (auth) => {
      const params = request.nextUrl.searchParams;
      const list = (name: string) =>
        params.has(name) ? params.getAll(name) : undefined;
      const input = parseRequest(searchSchema, {
        ...Object.fromEntries(params),
        sources: list("sources"),
        tags: list("tags"),
      });
      return Response.json(await searchSaves(auth, input));
    },
    { tokens: true },
  );
}
