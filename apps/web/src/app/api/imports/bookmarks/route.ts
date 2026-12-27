import { importBookmarksSchema } from "@sb/shared";
import { parseRequest, readJson, withAuth } from "@/server/api";
import { importBookmarks } from "@/server/imports";

export function POST(request: Request) {
  return withAuth(
    request,
    async (auth) => {
      const body = await readJson(request);
      const input = parseRequest(importBookmarksSchema, body);
      return Response.json(await importBookmarks(auth, input));
    },
    { tokens: true },
  );
}
