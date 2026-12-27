import { listItemsSchema, saveItemSchema } from "@sb/shared";
import type { NextRequest } from "next/server";
import { parseRequest, readJson, withAuth } from "@/server/api";
import { listItems, saveItem } from "@/server/items";

export function GET(request: NextRequest) {
  return withAuth(
    request,
    async (auth) => {
      const params = Object.fromEntries(request.nextUrl.searchParams);
      return Response.json(
        await listItems(auth, parseRequest(listItemsSchema, params)),
      );
    },
    { tokens: true },
  );
}

export function POST(request: NextRequest) {
  return withAuth(
    request,
    async (auth) => {
      const input = parseRequest(saveItemSchema, await readJson(request));
      const result = await saveItem(auth, input);
      return Response.json(result, { status: result.duplicate ? 200 : 201 });
    },
    { tokens: true },
  );
}
