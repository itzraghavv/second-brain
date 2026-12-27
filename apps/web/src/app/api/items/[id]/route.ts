import { updateItemSchema } from "@sb/shared";
import type { NextRequest } from "next/server";
import { parseId, parseRequest, readJson, withAuth } from "@/server/api";
import { deleteItem, getItem, updateItem } from "@/server/items";

type Context = RouteContext<"/api/items/[id]">;

export function GET(request: NextRequest, context: Context) {
  return withAuth(
    request,
    async (auth) => Response.json(await getItem(auth, await itemId(context))),
    { tokens: true },
  );
}

export function PATCH(request: NextRequest, context: Context) {
  return withAuth(request, async (auth) => {
    const id = await itemId(context);
    const changes = parseRequest(updateItemSchema, await readJson(request));
    return Response.json(await updateItem(auth, id, changes));
  });
}

export function DELETE(request: NextRequest, context: Context) {
  return withAuth(request, async (auth) => {
    await deleteItem(auth, await itemId(context));
    return new Response(null, { status: 204 });
  });
}

async function itemId(context: Context): Promise<string> {
  const { id } = await context.params;
  return parseId(id, "That save doesn't exist.");
}
